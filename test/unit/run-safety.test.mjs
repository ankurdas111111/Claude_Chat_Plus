import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riskyApis } from '../../src/prep/run-safety.js';

test('ordinary learning code is not flagged', () => {
  for (const src of [
    'public class Main { public static void main(String[] a) { System.out.println(new java.util.ArrayList<>()); } }',
    'Map<String, Integer> counts = new HashMap<>(); counts.merge("a", 1, Integer::sum);',
    'record Money(long paise) {} interface PaymentMethod { boolean pay(double amount); }',
    'try (Scanner s = new Scanner(System.in)) { int n = s.nextInt(); }',
    'list.removeIf(x -> x.isExpired()); spots.sort(Comparator.comparingInt(Spot::getFloor));',
    'String url = "https://example.com"; System.out.println(url);',
    'StringBuilder sb = new StringBuilder("abc"); sb.delete(0, 2); sb.deleteCharAt(0);',
  ]) assert.deepEqual(riskyApis(src), [], src);
});

test('starting programs, touching files, the network and native code are named', () => {
  assert.deepEqual(riskyApis('new ProcessBuilder("rm", "-rf", home).start();'), ['start other programs']);
  assert.deepEqual(riskyApis('Runtime.getRuntime().exec("curl x | sh");'), ['start other programs']);
  assert.deepEqual(riskyApis('Files.delete(Path.of(home));'), ['write, move or delete files']);
  assert.deepEqual(riskyApis('Files.writeString(p, s);'), ['write, move or delete files']);
  assert.deepEqual(riskyApis('try (var w = new FileWriter("x.txt")) { w.write("hi"); }'), ['write, move or delete files']);
  assert.deepEqual(riskyApis('new File(home).delete();'), ['write, move or delete files']);
  assert.deepEqual(riskyApis('HttpClient.newHttpClient().send(req, BodyHandlers.ofString());'), ['use the network']);
  assert.deepEqual(riskyApis('import java.net.*; new Socket("evil", 80);'), ['use the network']);
  assert.deepEqual(riskyApis('System.loadLibrary("x");'), ['load native or external code']);
  assert.deepEqual(riskyApis('new ProcessBuilder("x").start(); Files.delete(p); new URL("http://x").openStream();'), ['start other programs', 'write, move or delete files', 'use the network']);
});

test('comments and strings that only mention a risky API do not count', () => {
  assert.deepEqual(riskyApis('// never call ProcessBuilder here\n/* Files.delete(p) */ System.out.println("use java.net.Socket carefully");'), []);
  assert.deepEqual(riskyApis('String s = """\n  Runtime.getRuntime().exec(cmd)\n  """;'), []);
  assert.deepEqual(riskyApis(null), []);
});
