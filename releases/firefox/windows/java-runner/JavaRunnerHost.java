// Claude Chat Plus - local Java runner (Chrome native messaging host).
//
// Compiles and runs Java code from the extension on YOUR machine with YOUR JDK.
// Nothing is sent over the network. Chrome starts this program only for the extension ID
// listed in the host manifest, and only when you press Compile / Run / Test.
//
// Protocol: Chrome native messaging (4-byte little-endian length + UTF-8 JSON, on stdin/stdout).
// Request:  {"action":"ping"|"compile"|"run"|"test"|"cases", "files":[{"name":"A.java","content":"..."}],
//            "mainClass":"pkg.Main", "tests":["pkg.FooTest"], "stdin":"", "timeoutMs":10000,
//            "cases":[{"stdin":"..."}]}
// Response: {"ok":true, "javaVersion":"21", "actions":[...], "compile":{...}, "run":{...}, "tests":[...], "cases":[...]}
// "cases" compiles once and runs mainClass once per case (stdin), returning one run result per case.
//
// Safety limits: file names must be plain Java identifiers + ".java"; class names to run must be
// Java names (never launcher options); at most 60 files and 2 MB of source; each program run is
// killed after its timeout (max 30 s) even if it never reads its input; each output stream is
// capped at 64 KB (marked "[output truncated]"); one reply stays under the browser's 1 MB
// native-messaging limit (later cases/tests are skipped once it is spent); the temporary folder is
// deleted afterwards, also when the browser stops the runner mid-run.
// Programs are NOT sandboxed: they run with your user's permissions, like code run in an IDE.
//
// C++ ("language":"cpp"): files must be plain names ending .cpp/.cc/.h/.hpp; "entry" lists the .cpp files to
// compile (default: every .cpp/.cc). Built with the C++ compiler the installer found (-Dccp.cxx) or c++/clang++/g++
// on PATH, -std=c++17 (or "std":"c++20"), with AddressSanitizer + UBSan where the toolchain has them. A fallback
// <bits/stdc++.h> is on the include path (after the system one) for compilers that lack it (Apple clang).

import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.StandardJavaFileManager;
import javax.tools.ToolProvider;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class JavaRunnerHost {
    static final int MAX_FILES = 60;
    static final int MAX_SOURCE_BYTES = 2_000_000;
    static final int MAX_OUTPUT_CHARS = 64 * 1024;
    static final long DEFAULT_TIMEOUT_MS = 10_000;
    static final long MAX_TIMEOUT_MS = 30_000;
    static final int MAX_CASES = 50;
    static final int MAX_CASE_OUTPUT_CHARS = 12 * 1024; // Chrome caps host replies at 1 MB
    static final long MAX_CASES_TOTAL_MS = 120_000;
    static final int MAX_TESTS = 50;
    /** Chrome rejects host replies over 1 MB (Firefox: 1 MB too); leave room for the envelope. */
    static final int REPLY_BUDGET_BYTES = 900_000;
    static final List<String> ACTIONS = List.of("ping", "compile", "run", "test", "cases");
    /** A fully qualified Java class name: never something the java launcher reads as an option or @argfile. */
    static final Pattern CLASS_NAME = Pattern.compile("[A-Za-z_$][A-Za-z0-9_$]*(\\.[A-Za-z_$][A-Za-z0-9_$]*)*");
    /** What a browser-initiated shutdown (SIGTERM) must clean up: the running program and the temp folder. */
    static volatile Process running;
    static volatile Path workDir;
    static final Pattern FILE_NAME = Pattern.compile("[A-Za-z_$][A-Za-z0-9_$]*\\.java");
    static final Pattern PACKAGE = Pattern.compile("^\\s*package\\s+([\\w.]+)\\s*;", Pattern.MULTILINE);
    static final Pattern MAIN_METHOD = Pattern.compile("static\\s+(?:public\\s+)?void\\s+main\\s*\\(|public\\s+static\\s+void\\s+main\\s*\\(");

    public static void main(String[] args) throws Exception {
        // Protect the protocol channel: anything printed by mistake goes to stderr.
        PrintStream protocolOut = new PrintStream(new FileOutputStream(FileDescriptor.out), true);
        System.setOut(System.err);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            Process p = running;
            if (p != null) {
                p.descendants().forEach(ProcessHandle::destroyForcibly);
                p.destroyForcibly();
            }
            Path d = workDir;
            if (d != null) deleteRecursively(d);
        }));
        InputStream in = new BufferedInputStream(new FileInputStream(FileDescriptor.in));

        Map<String, Object> response;
        try {
            String request = readMessage(in);
            if (request == null) return;
            response = handle(Json.parseObject(request));
        } catch (Throwable t) {
            response = new LinkedHashMap<>();
            response.put("ok", false);
            response.put("error", "Runner error: " + t);
        }
        writeMessage(protocolOut, Json.stringify(response));
    }

    // ---------- protocol ----------

    static String readMessage(InputStream in) throws IOException {
        byte[] header = in.readNBytes(4);
        if (header.length < 4) return null;
        int length = (header[0] & 0xff) | (header[1] & 0xff) << 8 | (header[2] & 0xff) << 16 | (header[3] & 0xff) << 24;
        if (length < 0 || length > 8_000_000) throw new IOException("Message too large: " + length);
        byte[] body = in.readNBytes(length);
        return new String(body, StandardCharsets.UTF_8);
    }

    static void writeMessage(OutputStream out, String json) throws IOException {
        byte[] body = json.getBytes(StandardCharsets.UTF_8);
        int n = body.length;
        out.write(new byte[]{(byte) n, (byte) (n >> 8), (byte) (n >> 16), (byte) (n >> 24)});
        out.write(body);
        out.flush();
    }

    // ---------- request handling ----------

    @SuppressWarnings("unchecked")
    static Map<String, Object> handle(Map<String, Object> req) throws Exception {
        Map<String, Object> res = new LinkedHashMap<>();
        String action = String.valueOf(req.getOrDefault("action", "ping"));
        res.put("ok", true);
        res.put("action", action);
        res.put("javaVersion", System.getProperty("java.version"));
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        res.put("javacAvailable", compiler != null);
        res.put("actions", ACTIONS);
        res.put("languages", List.of("java", "cpp"));
        if (action.equals("ping")) {
            String cxx = Cpp.compiler();
            res.put("cxx", cxx);
            res.put("cxxVersion", cxx == null ? null : Cpp.version(cxx));
            return res;
        }
        if ("cpp".equals(req.get("language"))) return Cpp.handle(req, res, action);

        if (compiler == null) {
            return fail(res, "This Java installation has no compiler (javac). Install a JDK 17+ and rerun the installer.");
        }
        List<Map<String, Object>> files = (List<Map<String, Object>>) req.getOrDefault("files", List.of());
        if (files.isEmpty()) return fail(res, "No files to compile.");
        if (files.size() > MAX_FILES) return fail(res, "Too many files (max " + MAX_FILES + ").");

        Path dir = Files.createTempDirectory("ccp-java-");
        workDir = dir;
        try {
            Path src = Files.createDirectories(dir.resolve("src"));
            Path out = Files.createDirectories(dir.resolve("out"));
            int total = 0;
            List<File> sources = new ArrayList<>();
            Map<String, String> fqnByFile = new LinkedHashMap<>();
            List<String> mainCandidates = new ArrayList<>();
            for (Map<String, Object> f : files) {
                String name = String.valueOf(f.get("name"));
                String content = String.valueOf(f.getOrDefault("content", ""));
                if (!FILE_NAME.matcher(name).matches()) return fail(res, "Invalid file name: " + name);
                total += content.length();
                if (total > MAX_SOURCE_BYTES) return fail(res, "Source code too large (max 2 MB).");
                Path p = src.resolve(name);
                Files.writeString(p, content, StandardCharsets.UTF_8);
                sources.add(p.toFile());
                Matcher pm = PACKAGE.matcher(content);
                String simple = name.substring(0, name.length() - 5);
                String fqn = pm.find() ? pm.group(1) + "." + simple : simple;
                fqnByFile.put(name, fqn);
                if (MAIN_METHOD.matcher(content).find()) mainCandidates.add(fqn);
            }

            Map<String, Object> compile = compile(compiler, sources, out, src);
            res.put("compile", compile);
            if (!Boolean.TRUE.equals(compile.get("success")) || action.equals("compile")) return res;

            long timeout = timeoutOf(req);
            String stdin = String.valueOf(req.getOrDefault("stdin", ""));
            if (action.equals("run") || action.equals("cases")) {
                Object requested = req.get("mainClass");
                String mainClass = requested instanceof String s && !s.isBlank() ? s
                        : (mainCandidates.size() == 1 ? mainCandidates.get(0) : null);
                if (mainClass == null) {
                    return fail(res, mainCandidates.isEmpty()
                            ? "No class has a main method. Add: public static void main(String[] args)"
                            : "Several classes have a main method; choose one: " + String.join(", ", mainCandidates));
                }
                if (!CLASS_NAME.matcher(mainClass).matches()) return fail(res, "Invalid main class name: " + mainClass);
                if (action.equals("run")) {
                    res.put("run", execute(out, mainClass, stdin, timeout, MAX_OUTPUT_CHARS));
                } else {
                    List<Object> cases = (List<Object>) req.getOrDefault("cases", List.of());
                    if (cases.size() > MAX_CASES) return fail(res, "Too many test cases (max " + MAX_CASES + ").");
                    List<Map<String, Object>> results = new ArrayList<>();
                    ReplyBudget budget = new ReplyBudget();
                    long started = System.nanoTime();
                    for (Object c : cases) {
                        Map<String, Object> r;
                        if ((System.nanoTime() - started) / 1_000_000 > MAX_CASES_TOTAL_MS) {
                            r = skipped("Not run: the cases together took longer than " + MAX_CASES_TOTAL_MS / 1000 + " s.");
                        } else if (budget.spent()) {
                            r = skipped(ReplyBudget.SKIPPED);
                        } else {
                            Object in = c instanceof Map<?, ?> m ? m.get("stdin") : null;
                            r = budget.fit(execute(out, mainClass, in == null ? "" : String.valueOf(in), timeout, MAX_CASE_OUTPUT_CHARS));
                        }
                        results.add(r);
                    }
                    res.put("cases", results);
                }
            } else if (action.equals("test")) {
                List<Object> requestedTests = (List<Object>) req.getOrDefault("tests", List.of());
                if (requestedTests.size() > MAX_TESTS) return fail(res, "Too many test classes (max " + MAX_TESTS + ").");
                for (Object t : requestedTests) {
                    if (!CLASS_NAME.matcher(String.valueOf(t)).matches()) return fail(res, "Invalid test class name: " + t);
                }
                List<Map<String, Object>> results = new ArrayList<>();
                ReplyBudget budget = new ReplyBudget();
                for (Object t : requestedTests) {
                    Map<String, Object> r = budget.spent()
                            ? skipped(ReplyBudget.SKIPPED)
                            : budget.fit(execute(out, String.valueOf(t), "", timeout, MAX_OUTPUT_CHARS));
                    r.put("className", String.valueOf(t));
                    r.put("passed", Integer.valueOf(0).equals(r.get("exitCode")) && !Boolean.TRUE.equals(r.get("timedOut")));
                    results.add(r);
                }
                res.put("tests", results);
            } else {
                return fail(res, "Unknown action: " + action);
            }
            return res;
        } finally {
            deleteRecursively(dir);
            workDir = null;
        }
    }

    static Map<String, Object> skipped(String why) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("skipped", true);
        r.put("stderr", why);
        return r;
    }

    /**
     * Keeps a reply under REPLY_BUDGET_BYTES: each result is measured as JSON; one that does not fit has its
     * output trimmed (marked), and once the budget is spent the remaining results are skipped, not run.
     */
    static final class ReplyBudget {
        static final String SKIPPED = "Not run: the outputs so far fill one reply (the browser limits a reply to 1 MB). Print less, or run fewer at a time.";
        static final String TRIMMED = "\n[output trimmed: one reply is limited to 1 MB]";
        private int used;

        boolean spent() {
            return used >= REPLY_BUDGET_BYTES - 4096;
        }

        Map<String, Object> fit(Map<String, Object> r) {
            int size = bytes(r);
            int room = REPLY_BUDGET_BYTES - used;
            if (size > room) {
                // Split what is left between the two streams (bytes ≥ chars, so chars this many always fit).
                int keep = Math.max(0, (room - 1024) / 6);
                for (String k : List.of("stdout", "stderr")) {
                    String s = String.valueOf(r.getOrDefault(k, ""));
                    if (s.length() > keep) r.put(k, s.substring(0, keep) + TRIMMED);
                }
                size = bytes(r);
            }
            used += size;
            return r;
        }

        static int bytes(Map<String, Object> r) {
            return Json.stringify(r).getBytes(StandardCharsets.UTF_8).length;
        }
    }

    static Map<String, Object> fail(Map<String, Object> res, String message) {
        res.put("ok", false);
        res.put("error", message);
        return res;
    }

    static long timeoutOf(Map<String, Object> req) {
        Object t = req.get("timeoutMs");
        long ms = t instanceof Number n ? n.longValue() : DEFAULT_TIMEOUT_MS;
        return Math.max(1000, Math.min(ms, MAX_TIMEOUT_MS));
    }

    static Map<String, Object> compile(JavaCompiler compiler, List<File> sources, Path out, Path src) throws IOException {
        long start = System.nanoTime();
        DiagnosticCollector<JavaFileObject> collector = new DiagnosticCollector<>();
        StringWriter extraOutput = new StringWriter();
        boolean success;
        try (StandardJavaFileManager fm = compiler.getStandardFileManager(collector, Locale.ENGLISH, StandardCharsets.UTF_8)) {
            Iterable<? extends JavaFileObject> units = fm.getJavaFileObjectsFromFiles(sources);
            List<String> options = List.of("-d", out.toString(), "-encoding", "UTF-8", "-Xlint:unchecked", "-g");
            success = compiler.getTask(extraOutput, fm, collector, options, null, units).call();
        }
        List<Map<String, Object>> diagnostics = new ArrayList<>();
        for (Diagnostic<? extends JavaFileObject> d : collector.getDiagnostics()) {
            if (d.getKind() == Diagnostic.Kind.NOTE) continue;
            Map<String, Object> m = new LinkedHashMap<>();
            String file = null;
            if (d.getSource() != null) file = Paths.get(d.getSource().toUri()).getFileName().toString();
            m.put("file", file);
            m.put("line", d.getLineNumber() == Diagnostic.NOPOS ? null : d.getLineNumber());
            m.put("column", d.getColumnNumber() == Diagnostic.NOPOS ? null : d.getColumnNumber());
            m.put("kind", d.getKind() == Diagnostic.Kind.ERROR ? "error" : "warning");
            m.put("code", d.getCode());
            m.put("message", d.getMessage(Locale.ENGLISH));
            diagnostics.add(m);
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("success", success);
        result.put("diagnostics", diagnostics);
        result.put("output", extraOutput.toString());
        result.put("durationMs", (System.nanoTime() - start) / 1_000_000);
        return result;
    }

    static Map<String, Object> execute(Path classes, String mainClass, String stdin, long timeoutMs, int maxChars) throws Exception {
        String javaBin = Paths.get(System.getProperty("java.home"), "bin", isWindows() ? "java.exe" : "java").toString();
        ProcessBuilder pb = new ProcessBuilder(javaBin, "-ea", "-Dfile.encoding=UTF-8", "-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8", "-cp", classes.toString(), mainClass);
        pb.directory(classes.toFile());
        pb.environment().remove("JAVA_TOOL_OPTIONS"); // keep JVM banner noise out of program output
        Map<String, Object> r = exec(pb, stdin, timeoutMs, maxChars);
        r.put("mainClass", mainClass);
        return r;
    }

    /** Starts `pb`, feeds `stdin`, kills it (and its children) at the timeout; exit code, both outputs, duration. */
    static Map<String, Object> exec(ProcessBuilder pb, String stdin, long timeoutMs, int maxChars) throws Exception {
        long start = System.nanoTime();
        Process p = pb.start();
        running = p;
        StreamCollector out = new StreamCollector(p.getInputStream(), maxChars);
        StreamCollector err = new StreamCollector(p.getErrorStream(), maxChars);
        out.start();
        err.start();
        // Input is written on its own thread: a program that never reads it would otherwise block this write
        // once the pipe buffer is full (about 64 KB), and the timeout below would never start.
        Thread feeder = new Thread(() -> {
            try (OutputStream pin = p.getOutputStream()) {
                if (!stdin.isEmpty()) pin.write(stdin.getBytes(StandardCharsets.UTF_8));
            } catch (IOException ignored) {
                // The program exited (or was killed) before reading all of its input.
            }
        }, "stdin-feeder");
        feeder.setDaemon(true);
        feeder.start();
        boolean finished = p.waitFor(timeoutMs, TimeUnit.MILLISECONDS);
        if (!finished) {
            p.descendants().forEach(ProcessHandle::destroyForcibly);
            p.destroyForcibly();
            p.waitFor(2, TimeUnit.SECONDS);
        }
        out.join(2000);
        err.join(2000);
        running = null;
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("exitCode", finished ? p.exitValue() : null);
        r.put("timedOut", !finished);
        r.put("stdout", out.text());
        r.put("stderr", err.text());
        r.put("durationMs", (System.nanoTime() - start) / 1_000_000);
        return r;
    }

    static boolean isWindows() {
        return System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
    }

    static void deleteRecursively(Path dir) {
        try (var walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> p.toFile().delete());
        } catch (IOException ignored) {
            // Best effort: the OS cleans its temp folder eventually.
        }
    }

    /** Reads a stream on its own thread, keeping at most MAX_OUTPUT_CHARS. */
    static final class StreamCollector extends Thread {
        private final InputStream in;
        private final StringBuilder sb = new StringBuilder();
        private final int max;
        private boolean truncated;

        StreamCollector(InputStream in, int max) {
            this.in = in;
            this.max = max;
            setDaemon(true);
        }

        @Override
        public void run() {
            try (Reader r = new InputStreamReader(in, StandardCharsets.UTF_8)) {
                char[] buf = new char[4096];
                int n;
                while ((n = r.read(buf)) != -1) {
                    synchronized (sb) {
                        int room = max - sb.length();
                        if (room > 0) sb.append(buf, 0, Math.min(n, room));
                        if (n > room) truncated = true;
                    }
                }
            } catch (IOException ignored) {
                // Process killed.
            }
        }

        String text() {
            synchronized (sb) {
                return truncated ? sb + "\n[output truncated at " + max / 1024 + " KB]" : sb.toString();
            }
        }
    }

    // ---------- C++ ----------

    static final class Cpp {
        static final Pattern FILE = Pattern.compile("[A-Za-z_][A-Za-z0-9_]*(?:[.-][A-Za-z0-9_]+)*\\.(?:cpp|cc|cxx|h|hpp)");
        static final Pattern SOURCE = Pattern.compile(".*\\.(?:cpp|cc|cxx)");
        /** clang and gcc: "src/a.cpp:3:5: error: message". */
        static final Pattern DIAG = Pattern.compile("^(.+?):(\\d+):(\\d+): (fatal error|error|warning): (.*)$", Pattern.MULTILINE);
        static final List<String> STDS = List.of("c++17", "c++20");
        static final String BITS = String.join("\n",
                "// Fallback <bits/stdc++.h> for compilers without it (Apple clang). Found only after the system one.",
                "#pragma once",
                "#include <algorithm>", "#include <array>", "#include <bitset>", "#include <cassert>", "#include <cctype>",
                "#include <chrono>", "#include <climits>", "#include <cmath>", "#include <complex>", "#include <cstdint>",
                "#include <cstdio>", "#include <cstdlib>", "#include <cstring>", "#include <ctime>", "#include <deque>",
                "#include <fstream>", "#include <functional>", "#include <iomanip>", "#include <iostream>", "#include <iterator>",
                "#include <limits>", "#include <list>", "#include <map>", "#include <memory>", "#include <numeric>",
                "#include <optional>", "#include <queue>", "#include <random>", "#include <set>", "#include <sstream>",
                "#include <stack>", "#include <string>", "#include <string_view>", "#include <tuple>", "#include <unordered_map>",
                "#include <unordered_set>", "#include <utility>", "#include <variant>", "#include <vector>",
                "#if __cplusplus >= 202002L",
                "#include <bit>", "#include <numbers>", "#include <ranges>", "#include <span>",
                "#endif", "");

        /** The compiler: -Dccp.cxx (set by the installer), $CXX, then c++ / clang++ / g++ on PATH. */
        static String compiler() {
            List<String> tries = new ArrayList<>();
            String configured = System.getProperty("ccp.cxx", "");
            if (!configured.isBlank()) tries.add(configured);
            String env = System.getenv("CXX");
            if (env != null && !env.isBlank()) tries.add(env);
            String path = System.getenv("PATH");
            List<String> dirs = new ArrayList<>(path == null ? List.of() : Arrays.asList(path.split(File.pathSeparator)));
            if (!isWindows()) dirs.addAll(List.of("/usr/bin", "/usr/local/bin", "/opt/homebrew/bin"));
            for (String name : List.of("c++", "clang++", "g++")) {
                for (String d : dirs) {
                    if (d.isBlank()) continue;
                    tries.add(Paths.get(d, isWindows() ? name + ".exe" : name).toString());
                }
            }
            for (String t : tries) {
                File f = new File(t);
                if (f.isAbsolute() && f.isFile() && f.canExecute()) return f.getPath();
            }
            return null;
        }

        static String version(String cxx) {
            try {
                Map<String, Object> r = exec(new ProcessBuilder(cxx, "--version"), "", 5000, 2000);
                String first = String.valueOf(r.get("stdout")).lines().findFirst().orElse("").trim();
                return first.isEmpty() ? null : first;
            } catch (Exception e) {
                return null;
            }
        }

        @SuppressWarnings("unchecked")
        static Map<String, Object> handle(Map<String, Object> req, Map<String, Object> res, String action) throws Exception {
            if (!List.of("compile", "run", "cases").contains(action)) return fail(res, "C++ supports compile, run and cases, not " + action + ".");
            String cxx = compiler();
            if (cxx == null) {
                return fail(res, isWindows()
                        ? "No C++ compiler found. Install MSYS2 (pacman -S mingw-w64-ucrt-x86_64-gcc), add its bin folder to PATH, then rerun the installer."
                        : "No C++ compiler found. On macOS run: xcode-select --install (Linux: install g++). Then rerun the installer.");
            }
            res.put("cxx", cxx);
            List<Map<String, Object>> files = (List<Map<String, Object>>) req.getOrDefault("files", List.of());
            if (files.isEmpty()) return fail(res, "No files to compile.");
            if (files.size() > MAX_FILES) return fail(res, "Too many files (max " + MAX_FILES + ").");
            String std = String.valueOf(req.getOrDefault("std", "c++17"));
            if (!STDS.contains(std)) return fail(res, "Unsupported C++ standard: " + std);
            boolean sanitize = !Boolean.FALSE.equals(req.get("sanitize")) && !isWindows();

            Path dir = Files.createTempDirectory("ccp-cpp-");
            workDir = dir;
            try {
                Path src = Files.createDirectories(dir.resolve("src"));
                Path inc = Files.createDirectories(dir.resolve("include").resolve("bits"));
                Files.writeString(inc.resolve("stdc++.h"), BITS, StandardCharsets.UTF_8);
                int total = 0;
                Set<String> names = new LinkedHashSet<>();
                for (Map<String, Object> f : files) {
                    String name = String.valueOf(f.get("name"));
                    String content = String.valueOf(f.getOrDefault("content", ""));
                    if (!FILE.matcher(name).matches()) return fail(res, "Invalid C++ file name: " + name + " (use names like Solution.cpp or util.h).");
                    if (!names.add(name)) return fail(res, "Duplicate file: " + name);
                    total += content.length();
                    if (total > MAX_SOURCE_BYTES) return fail(res, "Source code too large (max 2 MB).");
                    Files.writeString(src.resolve(name), content, StandardCharsets.UTF_8);
                }
                List<String> entry = new ArrayList<>();
                Object requested = req.get("entry");
                if (requested instanceof List<?> l && !l.isEmpty()) {
                    for (Object e : l) {
                        String n = String.valueOf(e);
                        if (!names.contains(n) || !SOURCE.matcher(n).matches()) return fail(res, "Entry file not found or not a .cpp file: " + n);
                        entry.add(n);
                    }
                } else {
                    for (String n : names) if (SOURCE.matcher(n).matches()) entry.add(n);
                }
                if (entry.isEmpty()) return fail(res, "No .cpp file to compile.");

                Path bin = dir.resolve(isWindows() ? "main.exe" : "main");
                Map<String, Object> compile = compile(cxx, std, sanitize, src, dir.resolve("include"), entry, bin);
                if (sanitize && !Boolean.TRUE.equals(compile.get("success")) && ((List<?>) compile.get("diagnostics")).isEmpty()) {
                    // A toolchain without the sanitizer runtimes fails at link time: build again without them.
                    sanitize = false;
                    compile = compile(cxx, std, false, src, dir.resolve("include"), entry, bin);
                }
                compile.put("sanitized", sanitize);
                res.put("compile", compile);
                if (Boolean.TRUE.equals(compile.get("success"))) unquarantine(bin);
                if (!Boolean.TRUE.equals(compile.get("success")) || action.equals("compile")) return res;

                long timeout = timeoutOf(req);
                if (action.equals("run")) {
                    res.put("run", run(bin, String.valueOf(req.getOrDefault("stdin", "")), timeout, MAX_OUTPUT_CHARS));
                    return res;
                }
                List<Object> cases = (List<Object>) req.getOrDefault("cases", List.of());
                if (cases.size() > MAX_CASES) return fail(res, "Too many test cases (max " + MAX_CASES + ").");
                List<Map<String, Object>> results = new ArrayList<>();
                ReplyBudget budget = new ReplyBudget();
                long started = System.nanoTime();
                for (Object c : cases) {
                    Map<String, Object> r;
                    if ((System.nanoTime() - started) / 1_000_000 > MAX_CASES_TOTAL_MS) {
                        r = skipped("Not run: the cases together took longer than " + MAX_CASES_TOTAL_MS / 1000 + " s.");
                    } else if (budget.spent()) {
                        r = skipped(ReplyBudget.SKIPPED);
                    } else {
                        Object in = c instanceof Map<?, ?> m ? m.get("stdin") : null;
                        r = budget.fit(run(bin, in == null ? "" : String.valueOf(in), timeout, MAX_CASE_OUTPUT_CHARS));
                    }
                    results.add(r);
                }
                res.put("cases", results);
                return res;
            } finally {
                deleteRecursively(dir);
                workDir = null;
            }
        }

        /**
         * macOS: a host started by Firefox inherits its download quarantine, so the program it just built is
         * quarantined and Gatekeeper refuses to run it ("could not verify"). Lift the flag from that one file.
         */
        static void unquarantine(Path bin) {
            if (!System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("mac")) return;
            try {
                Process p = new ProcessBuilder("/usr/bin/xattr", "-d", "com.apple.quarantine", bin.toString()).redirectErrorStream(true).start();
                p.getInputStream().readAllBytes();
                p.waitFor(5, TimeUnit.SECONDS);
            } catch (Exception ignored) {
                // no quarantine to lift (Chrome, a terminal) or no xattr: running reports any real problem
            }
        }

        static Map<String, Object> compile(String cxx, String std, boolean sanitize, Path src, Path inc, List<String> entry, Path bin) throws Exception {
            List<String> cmd = new ArrayList<>(List.of(cxx, "-std=" + std, "-g", "-O1", "-Wall", "-fdiagnostics-color=never", "-idirafter", inc.toString()));
            if (sanitize) cmd.addAll(List.of("-fsanitize=address,undefined", "-fno-omit-frame-pointer", "-fno-sanitize-recover=undefined"));
            cmd.add("-o");
            cmd.add(bin.toString());
            for (String e : entry) cmd.add(src.resolve(e).toString());
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.directory(src.toFile());
            Map<String, Object> r = exec(pb, "", 60_000, MAX_OUTPUT_CHARS);
            String out = String.valueOf(r.get("stderr")) + String.valueOf(r.get("stdout"));
            String srcPrefix = src.toString() + File.separator;
            String clean = out.replace(srcPrefix, "").replace(inc.toString() + File.separator, "");
            List<Map<String, Object>> diagnostics = new ArrayList<>();
            Matcher m = DIAG.matcher(clean);
            while (m.find()) {
                String file = Paths.get(m.group(1)).getFileName().toString();
                Map<String, Object> d = new LinkedHashMap<>();
                d.put("file", file);
                d.put("line", Long.parseLong(m.group(2)));
                d.put("column", Long.parseLong(m.group(3)));
                d.put("kind", m.group(4).equals("warning") ? "warning" : "error");
                d.put("code", null);
                d.put("message", m.group(5));
                diagnostics.add(d);
            }
            Map<String, Object> result = new LinkedHashMap<>();
            boolean ok = Integer.valueOf(0).equals(r.get("exitCode")) && Files.exists(bin);
            result.put("success", ok);
            result.put("diagnostics", diagnostics);
            result.put("output", Boolean.TRUE.equals(r.get("timedOut")) ? "The compiler took longer than 60 s and was stopped." : clean);
            result.put("durationMs", r.get("durationMs"));
            return result;
        }

        static Map<String, Object> run(Path bin, String stdin, long timeoutMs, int maxChars) throws Exception {
            ProcessBuilder pb = new ProcessBuilder(bin.toString());
            pb.directory(bin.getParent().toFile());
            Map<String, String> env = pb.environment();
            env.put("ASAN_OPTIONS", "detect_leaks=0:color=never:abort_on_error=0");
            env.put("UBSAN_OPTIONS", "print_stacktrace=1:color=never");
            env.put("MallocNanoZone", "0"); // macOS: silences ASan's "nano zone abandoned" warning
            Map<String, Object> r = exec(pb, stdin, timeoutMs, maxChars);
            Object code = r.get("exitCode");
            if (code instanceof Integer c && c > 128 && !isWindows()) r.put("signal", c - 128);
            return r;
        }
    }

    // ---------- minimal JSON (no dependencies) ----------

    static final class Json {
        private final String s;
        private int i;

        private Json(String s) {
            this.s = s;
        }

        @SuppressWarnings("unchecked")
        static Map<String, Object> parseObject(String text) {
            Object v = new Json(text).value();
            if (!(v instanceof Map)) throw new IllegalArgumentException("Expected a JSON object");
            return (Map<String, Object>) v;
        }

        private Object value() {
            ws();
            char c = s.charAt(i);
            if (c == '{') return object();
            if (c == '[') return array();
            if (c == '"') return string();
            if (s.startsWith("true", i)) { i += 4; return true; }
            if (s.startsWith("false", i)) { i += 5; return false; }
            if (s.startsWith("null", i)) { i += 4; return null; }
            return number();
        }

        private Map<String, Object> object() {
            Map<String, Object> m = new LinkedHashMap<>();
            i++;
            ws();
            if (s.charAt(i) == '}') { i++; return m; }
            while (true) {
                ws();
                String k = string();
                ws();
                expect(':');
                m.put(k, value());
                ws();
                if (s.charAt(i) == ',') { i++; continue; }
                expect('}');
                return m;
            }
        }

        private List<Object> array() {
            List<Object> l = new ArrayList<>();
            i++;
            ws();
            if (s.charAt(i) == ']') { i++; return l; }
            while (true) {
                l.add(value());
                ws();
                if (s.charAt(i) == ',') { i++; continue; }
                expect(']');
                return l;
            }
        }

        private String string() {
            expect('"');
            StringBuilder sb = new StringBuilder();
            while (true) {
                char c = s.charAt(i++);
                if (c == '"') return sb.toString();
                if (c != '\\') { sb.append(c); continue; }
                char e = s.charAt(i++);
                switch (e) {
                    case 'n' -> sb.append('\n');
                    case 't' -> sb.append('\t');
                    case 'r' -> sb.append('\r');
                    case 'b' -> sb.append('\b');
                    case 'f' -> sb.append('\f');
                    case 'u' -> { sb.append((char) Integer.parseInt(s.substring(i, i + 4), 16)); i += 4; }
                    default -> sb.append(e);
                }
            }
        }

        private Number number() {
            int start = i;
            while (i < s.length() && "+-0123456789.eE".indexOf(s.charAt(i)) >= 0) i++;
            String n = s.substring(start, i);
            if (n.contains(".") || n.contains("e") || n.contains("E")) return Double.parseDouble(n);
            return Long.parseLong(n);
        }

        private void ws() {
            while (i < s.length() && Character.isWhitespace(s.charAt(i))) i++;
        }

        private void expect(char c) {
            if (s.charAt(i) != c) throw new IllegalArgumentException("Expected '" + c + "' at " + i);
            i++;
        }

        static String stringify(Object v) {
            StringBuilder sb = new StringBuilder();
            write(sb, v);
            return sb.toString();
        }

        @SuppressWarnings("unchecked")
        private static void write(StringBuilder sb, Object v) {
            if (v == null) sb.append("null");
            else if (v instanceof String str) quote(sb, str);
            else if (v instanceof Number || v instanceof Boolean) sb.append(v);
            else if (v instanceof Map<?, ?> m) {
                sb.append('{');
                boolean first = true;
                for (Map.Entry<?, ?> e : m.entrySet()) {
                    if (!first) sb.append(',');
                    first = false;
                    quote(sb, String.valueOf(e.getKey()));
                    sb.append(':');
                    write(sb, e.getValue());
                }
                sb.append('}');
            } else if (v instanceof Collection<?> c) {
                sb.append('[');
                boolean first = true;
                for (Object o : c) {
                    if (!first) sb.append(',');
                    first = false;
                    write(sb, o);
                }
                sb.append(']');
            } else quote(sb, String.valueOf(v));
        }

        private static void quote(StringBuilder sb, String str) {
            sb.append('"');
            for (int k = 0; k < str.length(); k++) {
                char c = str.charAt(k);
                switch (c) {
                    case '"' -> sb.append("\\\"");
                    case '\\' -> sb.append("\\\\");
                    case '\n' -> sb.append("\\n");
                    case '\r' -> sb.append("\\r");
                    case '\t' -> sb.append("\\t");
                    default -> {
                        if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                        else sb.append(c);
                    }
                }
            }
            sb.append('"');
        }
    }
}
