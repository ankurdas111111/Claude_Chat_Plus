// Drill decks: short "type it from memory" exercises. Pure data (test/unit/drill-decks.test.mjs compiles and
// runs every reference answer against its hidden check with a real JDK, and proves an empty answer fails).
//
// Code drills: { id, deck, title, ask, scope, pre?, post, answer, support?, must?, concepts }
//   scope 'stmt'   your lines go inside main(), after `pre` and before `post`
//   scope 'method' your static method(s) go in the check class; `post` calls them
//   scope 'type'   your classes / interfaces / enums / records go in their own file; `post` uses them
//   support        extra top-level types the drill gives you (shown with the question)
//   must           [[regex source, what to use]]: the idiom the drill is about must appear in your answer
// Blank drills:  { id, deck, kind: 'blank', title, ask, code (blanks written ___), answers: [[accepted…]], why }
// Choice drills: { id, deck, kind: 'choice', title, ask, options, correct (index), why }
const J = String.raw;
const code = (deck) => (id, title, ask, spec) => ({ id: `${deck}-${id}`, deck, kind: 'code', title, ask, scope: 'stmt', pre: '', support: '', must: [], concepts: [], ...spec });

const dsa = code('dsa');
const lld = code('lld');

const NODE = J`class ListNode {
    int val;
    ListNode next;
    ListNode(int val) { this.val = val; }
}`;
const TREE = J`class TreeNode {
    int val;
    TreeNode left, right;
    TreeNode(int val) { this.val = val; }
}`;

export const DSA_DRILLS = [
  dsa('arr-decl', 'Declare arrays', 'Declare an int array `a` of length 5 (all zeros), and an int array `b` holding 3, 1, 2.', {
    post: J`check(a.length == 5 && a[0] == 0, "a should have length 5");
check(b.length == 3 && b[0] == 3 && b[2] == 2, "b should hold 3, 1, 2");`,
    answer: J`int[] a = new int[5];
int[] b = {3, 1, 2};`,
    concepts: ['arrays'],
  }),
  dsa('arr-2d', '2D array + Arrays.fill', 'Declare a 3×4 int grid `g`. Set every cell of row 1 to 7 with Arrays.fill.', {
    post: J`check(g.length == 3 && g[0].length == 4, "g should be 3 rows of 4");
check(g[1][0] == 7 && g[1][3] == 7 && g[0][0] == 0, "only row 1 should be 7");`,
    answer: J`int[][] g = new int[3][4];
Arrays.fill(g[1], 7);`,
    must: [['Arrays\\.fill', 'Arrays.fill']],
    concepts: ['arrays'],
  }),
  dsa('arr-sort-desc', 'Sort an array descending', 'Sort `Integer[] a` from largest to smallest.', {
    pre: J`Integer[] a = {3, 9, 1, 7};`,
    post: J`check(a[0] == 9 && a[1] == 7 && a[3] == 1, "a should be 9, 7, 3, 1");`,
    answer: J`Arrays.sort(a, Collections.reverseOrder());`,
    concepts: ['arrays', 'compare'],
  }),
  dsa('sort-2d', 'Sort intervals by start', 'Sort `int[][] iv` by the first element of each row, ascending, with a lambda comparator.', {
    pre: J`int[][] iv = {{5, 6}, {1, 9}, {3, 4}};`,
    post: J`check(iv[0][0] == 1 && iv[1][0] == 3 && iv[2][0] == 5, "rows should start 1, 3, 5");`,
    answer: J`Arrays.sort(iv, (x, y) -> Integer.compare(x[0], y[0]));`,
    must: [['->', 'a lambda (x, y) -> …']],
    concepts: ['compare', 'lambdas'],
  }),
  dsa('list-basic', 'ArrayList basics', 'Create `List<Integer> list`, add 4, 8 and 15, then remove the element at index 0.', {
    post: J`check(list.size() == 2 && list.get(0) == 8 && list.get(1) == 15, "list should be [8, 15]");`,
    answer: J`List<Integer> list = new ArrayList<>();
list.add(4);
list.add(8);
list.add(15);
list.remove(0);`,
    concepts: ['list'],
  }),
  dsa('list-remove-value', 'Remove a value, not an index', '`list` holds 4, 15, 8. Remove the VALUE 15 (list.remove(15) would mean index 15).', {
    pre: J`List<Integer> list = new ArrayList<>(List.of(4, 15, 8));`,
    post: J`check(list.size() == 2 && !list.contains(15), "15 should be gone, the rest kept");`,
    answer: J`list.remove(Integer.valueOf(15));`,
    concepts: ['list', 'types'],
  }),
  dsa('list-sort', 'Sort a list by two keys', 'Sort `List<String> names` by length, and alphabetically when lengths tie.', {
    pre: J`List<String> names = new ArrayList<>(List.of("bob", "al", "amy", "zed", "jo"));`,
    post: J`check(names.equals(List.of("al", "jo", "amy", "bob", "zed")), "expected [al, jo, amy, bob, zed] but got " + names);`,
    answer: J`names.sort(Comparator.comparing(String::length).thenComparing(Comparator.naturalOrder()));`,
    concepts: ['compare', 'lambdas'],
  }),
  dsa('sort-objects', 'Sort objects with Comparator', 'Sort `List<P> ps` by age, oldest first; same age → by name A–Z. `P` is a record with name() and age().', {
    support: J`record P(String name, int age) {}`,
    pre: J`List<P> ps = new ArrayList<>(List.of(new P("zoe", 30), new P("al", 41), new P("bo", 30)));`,
    post: J`check(ps.get(0).name().equals("al") && ps.get(1).name().equals("bo") && ps.get(2).name().equals("zoe"), "expected al, bo, zoe");`,
    answer: J`ps.sort(Comparator.comparingInt(P::age).reversed().thenComparing(P::name));`,
    concepts: ['compare'],
  }),
  dsa('list-to-array', 'List<Integer> → int[]', 'Turn `List<Integer> list` into `int[] arr` with the same values.', {
    pre: J`List<Integer> list = List.of(3, 1, 2);`,
    post: J`check(arr.length == 3 && arr[0] == 3 && arr[2] == 2, "arr should be 3, 1, 2");`,
    answer: J`int[] arr = list.stream().mapToInt(Integer::intValue).toArray();`,
    concepts: ['list', 'streams'],
  }),
  dsa('remove-if', 'Remove while iterating', 'Remove every even number from `list` without a ConcurrentModificationException.', {
    pre: J`List<Integer> list = new ArrayList<>(List.of(1, 2, 3, 4, 6, 7));`,
    post: J`check(list.equals(List.of(1, 3, 7)), "expected [1, 3, 7] but got " + list);`,
    answer: J`list.removeIf(x -> x % 2 == 0);`,
    concepts: ['iteration', 'lambdas'],
  }),
  dsa('map-count', 'Count characters with a HashMap', 'Build `Map<Character, Integer> freq` counting each character of `String s`, using getOrDefault.', {
    pre: J`String s = "banana";`,
    post: J`check(freq.size() == 3 && freq.get('a') == 3 && freq.get('n') == 2 && freq.get('b') == 1, "expected a=3, n=2, b=1 but got " + freq);`,
    answer: J`Map<Character, Integer> freq = new HashMap<>();
for (char c : s.toCharArray()) {
    freq.put(c, freq.getOrDefault(c, 0) + 1);
}`,
    must: [['getOrDefault', 'getOrDefault']],
    concepts: ['map'],
  }),
  dsa('map-merge', 'Count words with merge', 'Build `Map<String, Integer> count` from `String[] words`, using merge.', {
    pre: J`String[] words = {"a", "b", "a", "c", "a"};`,
    post: J`check(count.get("a") == 3 && count.get("b") == 1 && count.size() == 3, "expected a=3, b=1, c=1 but got " + count);`,
    answer: J`Map<String, Integer> count = new HashMap<>();
for (String w : words) {
    count.merge(w, 1, Integer::sum);
}`,
    must: [['\\.merge\\(', 'merge']],
    concepts: ['map'],
  }),
  dsa('map-group', 'Group into lists with computeIfAbsent', 'Build `Map<Integer, List<String>> byLen` grouping `String[] words` by length, using computeIfAbsent.', {
    pre: J`String[] words = {"a", "bb", "cc", "d"};`,
    post: J`check(byLen.get(1).equals(List.of("a", "d")) && byLen.get(2).equals(List.of("bb", "cc")), "expected {1=[a, d], 2=[bb, cc]} but got " + byLen);`,
    answer: J`Map<Integer, List<String>> byLen = new HashMap<>();
for (String w : words) {
    byLen.computeIfAbsent(w.length(), k -> new ArrayList<>()).add(w);
}`,
    must: [['computeIfAbsent', 'computeIfAbsent']],
    concepts: ['map', 'lambdas'],
  }),
  dsa('map-iterate', 'Loop over a map', 'From `Map<String, Integer> score`, compute `int total` (sum of values) and `String best` (key with the largest value), looping over entrySet().', {
    pre: J`Map<String, Integer> score = Map.of("a", 3, "b", 9, "c", 5);`,
    post: J`check(total == 17, "total should be 17 but was " + total);
check("b".equals(best), "best should be b but was " + best);`,
    answer: J`int total = 0;
String best = null;
int max = Integer.MIN_VALUE;
for (Map.Entry<String, Integer> e : score.entrySet()) {
    total += e.getValue();
    if (e.getValue() > max) {
        max = e.getValue();
        best = e.getKey();
    }
}`,
    must: [['entrySet', 'entrySet()']],
    concepts: ['map', 'iteration'],
  }),
  dsa('set-dup', 'Find a duplicate with a HashSet', 'Set `boolean dup` to true when any value in `int[] nums` repeats, using a HashSet.', {
    pre: J`int[] nums = {1, 5, 3, 5};`,
    post: J`check(dup, "5 repeats, so dup should be true");`,
    answer: J`Set<Integer> seen = new HashSet<>();
boolean dup = false;
for (int n : nums) {
    if (!seen.add(n)) {
        dup = true;
    }
}`,
    must: [['HashSet', 'a HashSet']],
    concepts: ['set'],
  }),
  dsa('treemap', 'TreeMap floor and ceiling', 'Create `TreeMap<Integer, String> tm` with 10→"a", 20→"b", 30→"c". Then `Integer lo` = the greatest key ≤ 25 and `Integer hi` = the smallest key ≥ 25.', {
    post: J`check(tm.size() == 3 && tm.firstKey() == 10, "tm should hold 10, 20, 30");
check(lo == 20 && hi == 30, "lo should be 20 and hi 30");`,
    answer: J`TreeMap<Integer, String> tm = new TreeMap<>();
tm.put(10, "a");
tm.put(20, "b");
tm.put(30, "c");
Integer lo = tm.floorKey(25);
Integer hi = tm.ceilingKey(25);`,
    concepts: ['map'],
  }),
  dsa('deque-stack', 'Stack with ArrayDeque', 'Use `Deque<Integer> stack` as a stack: push 1, 2, 3; pop once into `int top`; peek into `int next`.', {
    post: J`check(top == 3 && next == 2 && stack.size() == 2, "top should be 3, next 2, and 2 items left");`,
    answer: J`Deque<Integer> stack = new ArrayDeque<>();
stack.push(1);
stack.push(2);
stack.push(3);
int top = stack.pop();
int next = stack.peek();`,
    concepts: ['queue'],
  }),
  dsa('deque-queue', 'Queue with ArrayDeque', 'Use `Queue<Integer> q` first-in-first-out: offer 1, 2, 3; poll once into `int first`.', {
    post: J`check(first == 1 && q.size() == 2 && q.peek() == 2, "first should be 1, then 2 at the head");`,
    answer: J`Queue<Integer> q = new ArrayDeque<>();
q.offer(1);
q.offer(2);
q.offer(3);
int first = q.poll();`,
    concepts: ['queue'],
  }),
  dsa('pq-min', 'Min-heap', 'Create a min-heap `PriorityQueue<Integer> pq`, add 5, 1, 3, then poll into `int smallest`.', {
    post: J`check(smallest == 1 && pq.size() == 2 && pq.peek() == 3, "smallest should be 1, then 3 on top");`,
    answer: J`PriorityQueue<Integer> pq = new PriorityQueue<>();
pq.add(5);
pq.add(1);
pq.add(3);
int smallest = pq.poll();`,
    concepts: ['queue'],
  }),
  dsa('pq-max', 'Max-heap', 'Create a MAX-heap `PriorityQueue<Integer> pq`, add 5, 1, 3, then poll into `int largest`.', {
    post: J`check(largest == 5 && pq.peek() == 3, "largest should be 5, then 3 on top");`,
    answer: J`PriorityQueue<Integer> pq = new PriorityQueue<>(Collections.reverseOrder());
pq.add(5);
pq.add(1);
pq.add(3);
int largest = pq.poll();`,
    concepts: ['queue', 'compare'],
  }),
  dsa('pq-pair', 'Heap of int[] with a comparator', 'Create `PriorityQueue<int[]> pq` ordered by the SECOND element of each array, smallest first.', {
    post: J`pq.add(new int[]{1, 9});
pq.add(new int[]{2, 3});
pq.add(new int[]{3, 5});
check(pq.poll()[1] == 3 && pq.poll()[1] == 5 && pq.poll()[1] == 9, "should come out ordered by the second element: 3, 5, 9");`,
    answer: J`PriorityQueue<int[]> pq = new PriorityQueue<>((x, y) -> Integer.compare(x[1], y[1]));`,
    concepts: ['queue', 'compare', 'lambdas'],
  }),
  dsa('pq-topk', 'K-th largest with a heap', 'Write `static int kthLargest(int[] nums, int k)` using a min-heap that never holds more than k numbers.', {
    scope: 'method',
    post: J`check(kthLargest(new int[]{3, 2, 1, 5, 6, 4}, 2) == 5, "2nd largest of 3,2,1,5,6,4 is 5");
check(kthLargest(new int[]{7}, 1) == 7, "1st largest of [7] is 7");
check(kthLargest(new int[]{2, 2, 3, 1}, 3) == 2, "3rd largest of 2,2,3,1 is 2");`,
    answer: J`static int kthLargest(int[] nums, int k) {
    PriorityQueue<Integer> pq = new PriorityQueue<>();
    for (int n : nums) {
        pq.add(n);
        if (pq.size() > k) {
            pq.poll();
        }
    }
    return pq.peek();
}`,
    must: [['PriorityQueue', 'a PriorityQueue']],
    concepts: ['queue'],
  }),
  dsa('string-reverse', 'Reverse with StringBuilder', 'Build `String rev`, the reverse of `String s`, with StringBuilder.', {
    pre: J`String s = "hello";`,
    post: J`check("olleh".equals(rev), "rev should be olleh but was " + rev);`,
    answer: J`String rev = new StringBuilder(s).reverse().toString();`,
    must: [['StringBuilder', 'StringBuilder']],
    concepts: ['strings'],
  }),
  dsa('string-builder', 'Join numbers with StringBuilder', 'From `int[] a` build `String out` like "1,2,3" (no trailing comma) with StringBuilder.', {
    pre: J`int[] a = {1, 2, 3};`,
    post: J`check("1,2,3".equals(out), "out should be 1,2,3 but was " + out);`,
    answer: J`StringBuilder sb = new StringBuilder();
for (int i = 0; i < a.length; i++) {
    if (i > 0) {
        sb.append(',');
    }
    sb.append(a[i]);
}
String out = sb.toString();`,
    must: [['StringBuilder', 'StringBuilder']],
    concepts: ['strings'],
  }),
  dsa('char-count', 'Letter counts in int[26]', 'For lowercase `String s`, build `int[] cnt` of size 26 where cnt[0] counts \'a\'.', {
    pre: J`String s = "banana";`,
    post: J`check(cnt.length == 26 && cnt[0] == 3 && cnt[1] == 1 && cnt[13] == 2, "expected a=3, b=1, n=2");`,
    answer: J`int[] cnt = new int[26];
for (char c : s.toCharArray()) {
    cnt[c - 'a']++;
}`,
    concepts: ['strings', 'arrays'],
  }),
  dsa('string-compare', 'Compare strings correctly', '`a` and `b` are different objects with the same text. Set `boolean same` (true here) and `int order` from compareTo.', {
    pre: J`String a = new String("hi");
String b = new String("hi");`,
    post: J`check(same, "same should be true: use equals, == compares references");
check(order == 0, "order should be 0");`,
    answer: J`boolean same = a.equals(b);
int order = a.compareTo(b);`,
    must: [['\\.equals\\(', 'equals']],
    concepts: ['strings', 'string-pool'],
  }),
  dsa('string-split', 'Split and join', 'Split `String line` on any run of whitespace into `String[] parts`, then join them with "-" into `String joined`.', {
    pre: J`String line = "to be  or";`,
    post: J`check(parts.length == 3, "parts should have 3 words but had " + parts.length);
check("to-be-or".equals(joined), "joined should be to-be-or but was " + joined);`,
    answer: J`String[] parts = line.split("\\s+");
String joined = String.join("-", parts);`,
    concepts: ['strings'],
  }),
  dsa('char-convert', 'char ↔ int ↔ String', 'Given `char c` (a digit) and `String num`: `int d` = the digit\'s value, `int n` = num as an int, `String back` = n as a String.', {
    pre: J`char c = '7';
String num = "42";`,
    post: J`check(d == 7, "d should be 7 but was " + d);
check(n == 42 && "42".equals(back), "n should be 42 and back the text 42");`,
    answer: J`int d = c - '0';
int n = Integer.parseInt(num);
String back = String.valueOf(n);`,
    concepts: ['types', 'strings'],
  }),
  dsa('int-long', 'Avoid int overflow', '`lo` and `hi` are large ints. Compute `long sum` = lo + hi without overflow, and `int mid` = their midpoint without overflow.', {
    pre: J`int lo = 2_000_000_000, hi = 2_100_000_000;`,
    post: J`check(sum == 4_100_000_000L, "sum should be 4100000000 but was " + sum);
check(mid == 2_050_000_000, "mid should be 2050000000 but was " + mid);`,
    answer: J`long sum = (long) lo + hi;
int mid = lo + (hi - lo) / 2;`,
    concepts: ['types', 'operators'],
  }),
  dsa('bits', 'Bit tricks', 'For `int x`: `boolean odd` using &, `int half` using a shift, `int bits` = how many 1-bits x has.', {
    pre: J`int x = 13;`,
    post: J`check(odd && half == 6 && bits == 3, "13 is odd, half is 6, and it has 3 one-bits");`,
    answer: J`boolean odd = (x & 1) == 1;
int half = x >> 1;
int bits = Integer.bitCount(x);`,
    concepts: ['operators'],
  }),
  dsa('prefix-sum', 'Prefix sums', 'From `int[] a` build `int[] pre` of length a.length + 1, where pre[i] is the sum of the first i elements.', {
    pre: J`int[] a = {2, 4, 1, 3};`,
    post: J`check(pre.length == 5 && pre[0] == 0 && pre[2] == 6 && pre[4] == 10, "pre should be 0, 2, 6, 7, 10");`,
    answer: J`int[] pre = new int[a.length + 1];
for (int i = 0; i < a.length; i++) {
    pre[i + 1] = pre[i] + a[i];
}`,
    concepts: ['arrays'],
  }),
  dsa('dirs', 'Grid neighbours', 'Declare `int[][] dirs` for the 4 neighbour moves. Count into `int nb` how many neighbours of (r, c) are inside a rows×cols grid.', {
    pre: J`int rows = 3, cols = 3, r = 0, c = 1;`,
    post: J`check(dirs.length == 4 && dirs[0].length == 2, "dirs should be 4 pairs");
check(nb == 3, "(0,1) in a 3x3 grid has 3 neighbours but nb was " + nb);`,
    answer: J`int[][] dirs = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
int nb = 0;
for (int[] d : dirs) {
    int nr = r + d[0], nc = c + d[1];
    if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
        nb++;
    }
}`,
    concepts: ['arrays', 'control'],
  }),
  dsa('binary-search', 'Binary search', 'Write `static int search(int[] a, int target)`: the index of target in sorted `a`, or -1.', {
    scope: 'method',
    post: J`int[] a = {1, 3, 5, 7, 9, 11};
check(search(a, 7) == 3, "7 is at index 3");
check(search(a, 1) == 0 && search(a, 11) == 5, "first and last elements must be found");
check(search(a, 4) == -1 && search(new int[0], 4) == -1, "a missing value returns -1");`,
    answer: J`static int search(int[] a, int target) {
    int lo = 0, hi = a.length - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] == target) {
            return mid;
        } else if (a[mid] < target) {
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return -1;
}`,
    concepts: ['control', 'arrays'],
  }),
  dsa('two-pointers', 'Two pointers', 'Write `static boolean isPalindrome(String s)` with two indexes moving inward (no reverse()).', {
    scope: 'method',
    post: J`check(isPalindrome("racecar") && isPalindrome("abba") && isPalindrome(""), "racecar, abba and the empty string are palindromes");
check(!isPalindrome("abca"), "abca is not a palindrome");`,
    answer: J`static boolean isPalindrome(String s) {
    int i = 0, j = s.length() - 1;
    while (i < j) {
        if (s.charAt(i) != s.charAt(j)) {
            return false;
        }
        i++;
        j--;
    }
    return true;
}`,
    must: [['charAt', 'charAt']],
    concepts: ['strings', 'control'],
  }),
  dsa('sliding-window', 'Fixed sliding window', 'Write `static int maxSum(int[] a, int k)`: the largest sum of k neighbouring elements, in one pass.', {
    scope: 'method',
    post: J`check(maxSum(new int[]{1, 4, 2, 10, 2, 3, 1, 0, 20}, 4) == 24, "expected 24");
check(maxSum(new int[]{5, -2, 3}, 3) == 6, "a window covering the whole array gives 6");
check(maxSum(new int[]{-5, -2, -3}, 1) == -2, "all negative: expected -2");`,
    answer: J`static int maxSum(int[] a, int k) {
    int sum = 0;
    for (int i = 0; i < k; i++) {
        sum += a[i];
    }
    int best = sum;
    for (int i = k; i < a.length; i++) {
        sum += a[i] - a[i - k];
        best = Math.max(best, sum);
    }
    return best;
}`,
    concepts: ['arrays', 'control'],
  }),
  dsa('graph-adj', 'Build an adjacency list', 'From `int n` nodes and undirected `int[][] edges`, build `List<List<Integer>> adj`.', {
    pre: J`int n = 4;
int[][] edges = {{0, 1}, {1, 2}};`,
    post: J`check(adj.size() == 4, "adj needs one list per node");
check(adj.get(0).equals(List.of(1)) && adj.get(1).containsAll(List.of(0, 2)) && adj.get(2).equals(List.of(1)) && adj.get(3).isEmpty(), "each edge must be added in both directions");`,
    answer: J`List<List<Integer>> adj = new ArrayList<>();
for (int i = 0; i < n; i++) {
    adj.add(new ArrayList<>());
}
for (int[] e : edges) {
    adj.get(e[0]).add(e[1]);
    adj.get(e[1]).add(e[0]);
}`,
    concepts: ['list'],
  }),
  dsa('bfs', 'BFS shortest path', 'Write `static int bfs(List<List<Integer>> adj, int src, int dst)`: the fewest edges from src to dst, or -1.', {
    scope: 'method',
    post: J`List<List<Integer>> adj = List.of(List.of(1, 2), List.of(0, 3), List.of(0, 3), List.of(1, 2, 4), List.of(3), List.of());
check(bfs(adj, 0, 4) == 3, "0 to 4 takes 3 edges");
check(bfs(adj, 2, 2) == 0, "a node is 0 edges from itself");
check(bfs(adj, 0, 5) == -1, "node 5 cannot be reached");`,
    answer: J`static int bfs(List<List<Integer>> adj, int src, int dst) {
    boolean[] seen = new boolean[adj.size()];
    Queue<Integer> q = new ArrayDeque<>();
    q.offer(src);
    seen[src] = true;
    int dist = 0;
    while (!q.isEmpty()) {
        for (int size = q.size(); size > 0; size--) {
            int u = q.poll();
            if (u == dst) {
                return dist;
            }
            for (int v : adj.get(u)) {
                if (!seen[v]) {
                    seen[v] = true;
                    q.offer(v);
                }
            }
        }
        dist++;
    }
    return -1;
}`,
    concepts: ['queue', 'control'],
  }),
  dsa('dfs', 'Recursive DFS', 'Write `static void dfs(List<List<Integer>> adj, int u, boolean[] seen)` marking every node reachable from u.', {
    scope: 'method',
    post: J`List<List<Integer>> adj = List.of(List.of(1), List.of(0, 2), List.of(1), List.of(4), List.of(3));
boolean[] seen = new boolean[5];
dfs(adj, 0, seen);
check(seen[0] && seen[1] && seen[2], "0, 1 and 2 are connected");
check(!seen[3] && !seen[4], "3 and 4 are in another component");`,
    answer: J`static void dfs(List<List<Integer>> adj, int u, boolean[] seen) {
    seen[u] = true;
    for (int v : adj.get(u)) {
        if (!seen[v]) {
            dfs(adj, v, seen);
        }
    }
}`,
    concepts: ['methods', 'control'],
  }),
  dsa('list-node', 'Linked-list node class', 'Write class `ListNode` with fields `int val` and `ListNode next`, and a constructor taking val.', {
    scope: 'type',
    post: J`ListNode a = new ListNode(1);
a.next = new ListNode(2);
check(a.val == 1 && a.next.val == 2 && a.next.next == null, "val and next should work");`,
    answer: NODE,
    concepts: ['classes', 'constructors'],
  }),
  dsa('list-reverse', 'Reverse a linked list', 'Write `static ListNode reverse(ListNode head)`, iteratively.', {
    scope: 'method',
    support: NODE,
    post: J`ListNode h = new ListNode(1);
h.next = new ListNode(2);
h.next.next = new ListNode(3);
ListNode r = reverse(h);
check(r.val == 3 && r.next.val == 2 && r.next.next.val == 1 && r.next.next.next == null, "1→2→3 should become 3→2→1");
check(reverse(null) == null, "an empty list stays empty");`,
    answer: J`static ListNode reverse(ListNode head) {
    ListNode prev = null;
    while (head != null) {
        ListNode next = head.next;
        head.next = prev;
        prev = head;
        head = next;
    }
    return prev;
}`,
    concepts: ['classes', 'control'],
  }),
  dsa('tree-inorder', 'Inorder traversal', 'Write `static void inorder(TreeNode root, List<Integer> out)`: left, node, right.', {
    scope: 'method',
    support: TREE,
    post: J`TreeNode root = new TreeNode(2);
root.left = new TreeNode(1);
root.right = new TreeNode(3);
List<Integer> out = new ArrayList<>();
inorder(root, out);
check(out.equals(List.of(1, 2, 3)), "expected [1, 2, 3] but got " + out);
inorder(null, out);`,
    answer: J`static void inorder(TreeNode root, List<Integer> out) {
    if (root == null) {
        return;
    }
    inorder(root.left, out);
    out.add(root.val);
    inorder(root.right, out);
}`,
    concepts: ['methods'],
  }),
  dsa('memo', 'Memoised recursion', 'Write `static long fib(int n, Map<Integer, Long> memo)` (fib(0)=0, fib(1)=1) that stores results in memo.', {
    scope: 'method',
    post: J`check(fib(10, new HashMap<>()) == 55, "fib(10) is 55");
check(fib(80, new HashMap<>()) == 23416728348467685L, "fib(80) must finish fast and fit in a long");`,
    answer: J`static long fib(int n, Map<Integer, Long> memo) {
    if (n < 2) {
        return n;
    }
    if (memo.containsKey(n)) {
        return memo.get(n);
    }
    long v = fib(n - 1, memo) + fib(n - 2, memo);
    memo.put(n, v);
    return v;
}`,
    concepts: ['map', 'methods'],
  }),
  dsa('dp-array', 'Bottom-up DP array', 'Write `static int climb(int n)`: the number of ways to climb n stairs taking 1 or 2 steps, with a dp array (no recursion).', {
    scope: 'method',
    post: J`check(climb(1) == 1 && climb(2) == 2 && climb(5) == 8 && climb(10) == 89, "expected climb(1)=1, climb(2)=2, climb(5)=8, climb(10)=89");`,
    answer: J`static int climb(int n) {
    int[] dp = new int[n + 2];
    dp[0] = 1;
    dp[1] = 1;
    for (int i = 2; i <= n; i++) {
        dp[i] = dp[i - 1] + dp[i - 2];
    }
    return dp[n];
}`,
    concepts: ['arrays', 'control'],
  }),
];

const SHAPES = J`interface Shape {
    double area();
}
class Circle implements Shape {
    final double r;
    Circle(double r) { this.r = r; }
    public double area() { return Math.PI * r * r; }
}
class Square implements Shape {
    final double side;
    Square(double side) { this.side = side; }
    public double area() { return side * side; }
}`;
const VEHICLE_TYPE = J`enum VehicleType { BIKE, CAR, TRUCK }`;

export const LLD_DRILLS = [
  lld('class-basic', 'A class with validation', 'Write class `Account`: private final String id, private long balance; constructor(String id); getId(), getBalance(); `void deposit(long amount)` that throws IllegalArgumentException when amount is not positive.', {
    scope: 'type',
    post: J`Account a = new Account("A1");
a.deposit(50);
check(a.getId().equals("A1") && a.getBalance() == 50, "id and balance should read back");
boolean threw = false;
try { a.deposit(0); } catch (IllegalArgumentException e) { threw = true; }
check(threw, "deposit(0) should throw IllegalArgumentException");
check(java.lang.reflect.Modifier.isPrivate(Account.class.getDeclaredField("balance").getModifiers()), "balance should be private");`,
    answer: J`public class Account {
    private final String id;
    private long balance;

    public Account(String id) {
        this.id = id;
    }

    public String getId() {
        return id;
    }

    public long getBalance() {
        return balance;
    }

    public void deposit(long amount) {
        if (amount <= 0) {
            throw new IllegalArgumentException("amount must be positive");
        }
        balance += amount;
    }
}`,
    concepts: ['classes', 'constructors', 'encapsulation'],
  }),
  lld('interface-impl', 'Interface + two implementations', 'Write interface `Shape` with `double area()`, and classes `Circle` (constructor: double r) and `Rect` (constructor: double w, double h) implementing it.', {
    scope: 'type',
    post: J`List<Shape> shapes = List.of(new Circle(1), new Rect(2, 3));
check(Math.abs(shapes.get(0).area() - Math.PI) < 1e-9, "a circle of radius 1 has area π");
check(shapes.get(1).area() == 6, "a 2x3 rect has area 6");`,
    answer: J`public interface Shape {
    double area();
}

class Circle implements Shape {
    private final double r;

    Circle(double r) {
        this.r = r;
    }

    @Override
    public double area() {
        return Math.PI * r * r;
    }
}

class Rect implements Shape {
    private final double w, h;

    Rect(double w, double h) {
        this.w = w;
        this.h = h;
    }

    @Override
    public double area() {
        return w * h;
    }
}`,
    concepts: ['interfaces', 'polymorphism'],
  }),
  lld('abstract', 'Abstract class', 'Write abstract class `Vehicle`: protected final String plate; constructor(plate); abstract `int wheels()`; concrete `String describe()` returning plate + ":" + wheels(). Then `Car extends Vehicle` with 4 wheels.', {
    scope: 'type',
    post: J`Vehicle v = new Car("KA01");
check(v.describe().equals("KA01:4"), "describe() should be KA01:4 but was " + v.describe());
check(java.lang.reflect.Modifier.isAbstract(Vehicle.class.getModifiers()), "Vehicle should be abstract");`,
    answer: J`public abstract class Vehicle {
    protected final String plate;

    protected Vehicle(String plate) {
        this.plate = plate;
    }

    public abstract int wheels();

    public String describe() {
        return plate + ":" + wheels();
    }
}

class Car extends Vehicle {
    Car(String plate) {
        super(plate);
    }

    @Override
    public int wheels() {
        return 4;
    }
}`,
    concepts: ['abstract', 'inheritance'],
  }),
  lld('enum-fields', 'Enum with a field', 'Write enum `VehicleType` with BIKE(1), CAR(2), TRUCK(4): a private final int and a method `int slots()`.', {
    scope: 'type',
    post: J`check(VehicleType.values().length == 3, "three constants");
check(VehicleType.TRUCK.slots() == 4 && VehicleType.valueOf("BIKE").slots() == 1, "TRUCK needs 4 slots, BIKE 1");`,
    answer: J`public enum VehicleType {
    BIKE(1), CAR(2), TRUCK(4);

    private final int slots;

    VehicleType(int slots) {
        this.slots = slots;
    }

    public int slots() {
        return slots;
    }
}`,
    concepts: ['enums-records'],
  }),
  lld('enum-switch', 'Switch on an enum', 'Write `static int fee(VehicleType t)` with a switch: BIKE 10, CAR 20, TRUCK 50.', {
    scope: 'method',
    support: VEHICLE_TYPE,
    post: J`check(fee(VehicleType.BIKE) == 10 && fee(VehicleType.CAR) == 20 && fee(VehicleType.TRUCK) == 50, "expected 10, 20, 50");`,
    answer: J`static int fee(VehicleType t) {
    return switch (t) {
        case BIKE -> 10;
        case CAR -> 20;
        case TRUCK -> 50;
    };
}`,
    must: [['switch', 'switch']],
    concepts: ['enums-records', 'control'],
  }),
  lld('equals', 'equals and hashCode', 'Write class `Point` (final int x, y; constructor) overriding equals and hashCode so equal points act as one HashMap key.', {
    scope: 'type',
    post: J`Set<Point> set = new HashSet<>();
set.add(new Point(1, 2));
check(set.contains(new Point(1, 2)), "an equal point should be found in a HashSet");
check(!new Point(1, 2).equals(new Point(2, 1)) && !new Point(1, 2).equals(null) && !new Point(1, 2).equals("x"), "different points, null and other types are not equal");`,
    answer: J`public class Point {
    private final int x, y;

    public Point(int x, int y) {
        this.x = x;
        this.y = y;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) {
            return true;
        }
        if (!(o instanceof Point)) {
            return false;
        }
        Point p = (Point) o;
        return x == p.x && y == p.y;
    }

    @Override
    public int hashCode() {
        return Objects.hash(x, y);
    }
}`,
    concepts: ['equals-hashcode'],
  }),
  lld('to-string', 'Override toString', 'Write class `Ticket` (int id, String spot; constructor) whose toString() returns "Ticket#<id>@<spot>".', {
    scope: 'type',
    post: J`check(new Ticket(7, "B2").toString().equals("Ticket#7@B2"), "expected Ticket#7@B2 but got " + new Ticket(7, "B2"));`,
    answer: J`public class Ticket {
    private final int id;
    private final String spot;

    public Ticket(int id, String spot) {
        this.id = id;
        this.spot = spot;
    }

    @Override
    public String toString() {
        return "Ticket#" + id + "@" + spot;
    }
}`,
    concepts: ['classes', 'polymorphism'],
  }),
  lld('record', 'Record with validation', 'Write record `Money(long amount, String currency)` with a compact constructor rejecting a negative amount (IllegalArgumentException), and `Money plus(Money other)`.', {
    scope: 'type',
    post: J`Money m = new Money(5, "INR").plus(new Money(7, "INR"));
check(m.amount() == 12 && m.currency().equals("INR"), "5 + 7 should be 12 INR");
check(m.equals(new Money(12, "INR")), "records with the same values are equal");
boolean threw = false;
try { new Money(-1, "INR"); } catch (IllegalArgumentException e) { threw = true; }
check(threw, "a negative amount should throw IllegalArgumentException");`,
    answer: J`public record Money(long amount, String currency) {
    public Money {
        if (amount < 0) {
            throw new IllegalArgumentException("amount must not be negative");
        }
    }

    public Money plus(Money other) {
        return new Money(amount + other.amount, currency);
    }
}`,
    must: [['\\brecord\\b', 'a record']],
    concepts: ['enums-records', 'immutability'],
  }),
  lld('immutable', 'Immutable class with a list', 'Write final class `Order`: private final String id and private final List<String> items; the constructor copies the list; `getItems()` returns a view nobody can modify; `getId()`.', {
    scope: 'type',
    post: J`List<String> src = new ArrayList<>(List.of("pen"));
Order o = new Order("O1", src);
src.add("ink");
check(o.getItems().size() == 1, "changing the caller's list afterwards must not change the order");
boolean threw = false;
try { o.getItems().add("x"); } catch (UnsupportedOperationException e) { threw = true; }
check(threw, "getItems() must not let callers add items");
check(java.lang.reflect.Modifier.isFinal(Order.class.getModifiers()) && o.getId().equals("O1"), "the class should be final");`,
    answer: J`public final class Order {
    private final String id;
    private final List<String> items;

    public Order(String id, List<String> items) {
        this.id = id;
        this.items = List.copyOf(items);
    }

    public String getId() {
        return id;
    }

    public List<String> getItems() {
        return items;
    }
}`,
    concepts: ['immutability', 'encapsulation'],
  }),
  lld('constants', 'Constants + utility class', 'Write final class `Limits` that cannot be instantiated: `public static final int MAX_FLOORS = 10;` and `static boolean valid(int floor)` (true for 0 to MAX_FLOORS inclusive).', {
    scope: 'type',
    post: J`check(Limits.MAX_FLOORS == 10 && Limits.valid(0) && Limits.valid(10) && !Limits.valid(11) && !Limits.valid(-1), "valid() should accept 0..10");
check(java.lang.reflect.Modifier.isPrivate(Limits.class.getDeclaredConstructors()[0].getModifiers()), "give it a private constructor");`,
    answer: J`public final class Limits {
    public static final int MAX_FLOORS = 10;

    private Limits() {
    }

    public static boolean valid(int floor) {
        return floor >= 0 && floor <= MAX_FLOORS;
    }
}`,
    concepts: ['static'],
  }),
  lld('builder', 'Builder pattern', 'Write class `Pizza` built only through a static nested `Builder`: `size(String)`, `cheese(boolean)`, `build()`; Pizza has a private constructor, `getSize()` and `hasCheese()`.', {
    scope: 'type',
    post: J`Pizza p = new Pizza.Builder().size("L").cheese(true).build();
check(p.getSize().equals("L") && p.hasCheese(), "size L with cheese");
check(java.lang.reflect.Modifier.isPrivate(Pizza.class.getDeclaredConstructors()[0].getModifiers()), "Pizza's constructor should be private");`,
    answer: J`public class Pizza {
    private final String size;
    private final boolean cheese;

    private Pizza(Builder b) {
        this.size = b.size;
        this.cheese = b.cheese;
    }

    public String getSize() {
        return size;
    }

    public boolean hasCheese() {
        return cheese;
    }

    public static class Builder {
        private String size;
        private boolean cheese;

        public Builder size(String size) {
            this.size = size;
            return this;
        }

        public Builder cheese(boolean cheese) {
            this.cheese = cheese;
            return this;
        }

        public Pizza build() {
            return new Pizza(this);
        }
    }
}`,
    concepts: ['pat-builder', 'nested'],
  }),
  lld('singleton', 'Thread-safe singleton', 'Write class `Registry` as a thread-safe singleton: private constructor and `static Registry getInstance()`.', {
    scope: 'type',
    post: J`check(Registry.getInstance() == Registry.getInstance(), "getInstance() must return the same object");
check(java.lang.reflect.Modifier.isPrivate(Registry.class.getDeclaredConstructors()[0].getModifiers()), "the constructor should be private");`,
    answer: J`public class Registry {
    private static final Registry INSTANCE = new Registry();

    private Registry() {
    }

    public static Registry getInstance() {
        return INSTANCE;
    }
}`,
    concepts: ['pat-singleton', 'static'],
  }),
  lld('strategy', 'Strategy pattern', 'Write interface `PricingStrategy` with `long price(int hours)`; `HourlyPricing` (20 per hour) and `FlatPricing` (always 100); and class `Parking` that takes a PricingStrategy in its constructor and has `long charge(int hours)`.', {
    scope: 'type',
    post: J`check(new Parking(new HourlyPricing()).charge(3) == 60, "hourly: 3 hours costs 60");
check(new Parking(new FlatPricing()).charge(3) == 100, "flat: always 100");
check(new Parking(h -> h * 5L).charge(2) == 10, "Parking must use whatever strategy it is given");`,
    answer: J`public interface PricingStrategy {
    long price(int hours);
}

class HourlyPricing implements PricingStrategy {
    @Override
    public long price(int hours) {
        return hours * 20L;
    }
}

class FlatPricing implements PricingStrategy {
    @Override
    public long price(int hours) {
        return 100;
    }
}

class Parking {
    private final PricingStrategy pricing;

    Parking(PricingStrategy pricing) {
        this.pricing = pricing;
    }

    long charge(int hours) {
        return pricing.price(hours);
    }
}`,
    concepts: ['pat-strategy', 'interfaces', 'composition'],
  }),
  lld('lambda-strategy', 'A strategy as a lambda', '`PricingStrategy` is a one-method interface. Create `PricingStrategy weekend` as a lambda charging 30 per hour.', {
    support: J`interface PricingStrategy {
    long price(int hours);
}`,
    post: J`check(weekend.price(2) == 60, "2 hours should cost 60");`,
    answer: J`PricingStrategy weekend = hours -> hours * 30L;`,
    must: [['->', 'a lambda']],
    concepts: ['lambdas', 'pat-strategy'],
  }),
  lld('factory', 'Static factory', 'Write class `ShapeFactory` with `static Shape create(String kind, double size)`: "circle" → Circle, "square" → Square, anything else → IllegalArgumentException.', {
    scope: 'type',
    support: SHAPES,
    post: J`check(ShapeFactory.create("circle", 1) instanceof Circle && ShapeFactory.create("square", 2).area() == 4, "circle and square should be created");
boolean threw = false;
try { ShapeFactory.create("hexagon", 1); } catch (IllegalArgumentException e) { threw = true; }
check(threw, "an unknown kind should throw IllegalArgumentException");`,
    answer: J`public class ShapeFactory {
    public static Shape create(String kind, double size) {
        switch (kind) {
            case "circle":
                return new Circle(size);
            case "square":
                return new Square(size);
            default:
                throw new IllegalArgumentException("Unknown shape: " + kind);
        }
    }
}`,
    concepts: ['pat-factory', 'static'],
  }),
  lld('observer', 'Observer pattern', 'Write interface `Listener` with `void onEvent(String e)`, and class `EventBus` with `subscribe(Listener)`, `unsubscribe(Listener)` and `publish(String e)` that calls every subscriber.', {
    scope: 'type',
    post: J`EventBus bus = new EventBus();
List<String> got = new ArrayList<>();
Listener a = e -> got.add("a:" + e);
Listener b = e -> got.add("b:" + e);
bus.subscribe(a);
bus.subscribe(b);
bus.publish("x");
bus.unsubscribe(a);
bus.publish("y");
check(got.equals(List.of("a:x", "b:x", "b:y")), "expected [a:x, b:x, b:y] but got " + got);`,
    answer: J`public interface Listener {
    void onEvent(String e);
}

class EventBus {
    private final List<Listener> listeners = new ArrayList<>();

    void subscribe(Listener l) {
        listeners.add(l);
    }

    void unsubscribe(Listener l) {
        listeners.remove(l);
    }

    void publish(String e) {
        for (Listener l : listeners) {
            l.onEvent(e);
        }
    }
}`,
    concepts: ['pat-observer', 'interfaces'],
  }),
  lld('state', 'A state machine with an enum', 'Write enum `Signal { RED, GREEN, YELLOW }` and class `Light` that starts RED; `next()` moves RED → GREEN → YELLOW → RED; `Signal state()`.', {
    scope: 'type',
    post: J`Light l = new Light();
check(l.state() == Signal.RED, "starts RED");
l.next();
check(l.state() == Signal.GREEN, "then GREEN");
l.next();
l.next();
check(l.state() == Signal.RED, "YELLOW goes back to RED");`,
    answer: J`enum Signal { RED, GREEN, YELLOW }

public class Light {
    private Signal state = Signal.RED;

    public void next() {
        switch (state) {
            case RED:
                state = Signal.GREEN;
                break;
            case GREEN:
                state = Signal.YELLOW;
                break;
            default:
                state = Signal.RED;
        }
    }

    public Signal state() {
        return state;
    }
}`,
    concepts: ['state-machine', 'enums-records'],
  }),
  lld('custom-exception', 'Checked exception', 'Write checked exception `InsufficientFundsException` (constructor takes a message) and class `Wallet` (constructor: long balance) with `void withdraw(long amount) throws InsufficientFundsException` and `long balance()`.', {
    scope: 'type',
    post: J`Wallet w = new Wallet(100);
w.withdraw(30);
check(w.balance() == 70, "100 - 30 leaves 70");
boolean threw = false;
try { w.withdraw(500); } catch (InsufficientFundsException e) { threw = e.getMessage() != null; }
check(threw && w.balance() == 70, "overdrawing should throw (with a message) and leave the balance alone");
check(!RuntimeException.class.isAssignableFrom(InsufficientFundsException.class), "make it a checked exception: extend Exception");`,
    answer: J`class InsufficientFundsException extends Exception {
    InsufficientFundsException(String message) {
        super(message);
    }
}

public class Wallet {
    private long balance;

    public Wallet(long balance) {
        this.balance = balance;
    }

    public void withdraw(long amount) throws InsufficientFundsException {
        if (amount > balance) {
            throw new InsufficientFundsException("Need " + amount + " but have " + balance);
        }
        balance -= amount;
    }

    public long balance() {
        return balance;
    }
}`,
    concepts: ['exceptions'],
  }),
  lld('generic-box', 'Generic class', 'Write generic class `Box<T>`: private T value; constructor; `T get()`; and `<R> Box<R> map(Function<T, R> f)`.', {
    scope: 'type',
    post: J`Box<Integer> len = new Box<>("abc").map(String::length);
check(len.get() == 3, "mapping \"abc\" with String::length should give 3");`,
    answer: J`public class Box<T> {
    private final T value;

    public Box(T value) {
        this.value = value;
    }

    public T get() {
        return value;
    }

    public <R> Box<R> map(Function<T, R> f) {
        return new Box<>(f.apply(value));
    }
}`,
    concepts: ['generics', 'lambdas'],
  }),
  lld('repository', 'Generic repository', 'Write interface `Repository<T, ID>` with `void save(ID id, T item)`, `Optional<T> findById(ID id)` and `List<T> findAll()`, and class `InMemoryRepository<T, ID>` implementing it with a HashMap.', {
    scope: 'type',
    post: J`Repository<String, Integer> repo = new InMemoryRepository<>();
repo.save(1, "a");
repo.save(2, "b");
repo.save(1, "A");
check(repo.findById(1).orElse("").equals("A") && repo.findById(9).isEmpty(), "save replaces by id; a missing id gives an empty Optional");
check(repo.findAll().size() == 2, "two items stored");`,
    answer: J`public interface Repository<T, ID> {
    void save(ID id, T item);

    Optional<T> findById(ID id);

    List<T> findAll();
}

class InMemoryRepository<T, ID> implements Repository<T, ID> {
    private final Map<ID, T> items = new HashMap<>();

    @Override
    public void save(ID id, T item) {
        items.put(id, item);
    }

    @Override
    public Optional<T> findById(ID id) {
        return Optional.ofNullable(items.get(id));
    }

    @Override
    public List<T> findAll() {
        return new ArrayList<>(items.values());
    }
}`,
    concepts: ['generics', 'interfaces', 'map'],
  }),
  lld('optional', 'Optional instead of null checks', 'Write `static String cityOf(Map<String, String> cityByUser, String user)` returning the city or "UNKNOWN", using Optional.', {
    scope: 'method',
    post: J`Map<String, String> m = Map.of("ann", "Pune");
check(cityOf(m, "ann").equals("Pune") && cityOf(m, "bob").equals("UNKNOWN"), "known user → city, unknown user → UNKNOWN");`,
    answer: J`static String cityOf(Map<String, String> cityByUser, String user) {
    return Optional.ofNullable(cityByUser.get(user)).orElse("UNKNOWN");
}`,
    must: [['Optional', 'Optional']],
    concepts: ['npe', 'modern'],
  }),
  lld('comparable', 'Comparable for priority', 'Write class `Task implements Comparable<Task>` (int priority, String name; constructor; getName()) so a PriorityQueue hands out the HIGHEST priority first.', {
    scope: 'type',
    post: J`PriorityQueue<Task> pq = new PriorityQueue<>();
pq.add(new Task(1, "low"));
pq.add(new Task(9, "high"));
pq.add(new Task(5, "mid"));
check(pq.poll().getName().equals("high") && pq.poll().getName().equals("mid"), "the highest priority should come out first");`,
    answer: J`public class Task implements Comparable<Task> {
    private final int priority;
    private final String name;

    public Task(int priority, String name) {
        this.priority = priority;
        this.name = name;
    }

    public String getName() {
        return name;
    }

    @Override
    public int compareTo(Task other) {
        return Integer.compare(other.priority, priority);
    }
}`,
    concepts: ['compare', 'interfaces'],
  }),
  lld('default-method', 'Interface default method', 'Write interface `Notifier` with abstract `void send(String msg)` and a default method `void sendAll(List<String> msgs)` that sends each one.', {
    scope: 'type',
    post: J`List<String> sent = new ArrayList<>();
Notifier n = sent::add;
n.sendAll(List.of("a", "b"));
check(sent.equals(List.of("a", "b")), "sendAll should call send for each message");`,
    answer: J`public interface Notifier {
    void send(String msg);

    default void sendAll(List<String> msgs) {
        for (String m : msgs) {
            send(m);
        }
    }
}`,
    must: [['\\bdefault\\b', 'a default method']],
    concepts: ['interfaces', 'modern'],
  }),
  lld('di', 'Constructor injection', '`PaymentGateway` is given. Write class `OrderService` that receives a PaymentGateway through its constructor (final field) and has `boolean place(long amount)` returning what the gateway returns.', {
    scope: 'type',
    support: J`interface PaymentGateway {
    boolean pay(long amount);
}`,
    post: J`check(new OrderService(a -> a < 100).place(50) && !new OrderService(a -> a < 100).place(500), "place() should return the gateway's answer");
check(java.lang.reflect.Modifier.isFinal(OrderService.class.getDeclaredFields()[0].getModifiers()), "the gateway field should be final");`,
    answer: J`public class OrderService {
    private final PaymentGateway gateway;

    public OrderService(PaymentGateway gateway) {
        this.gateway = gateway;
    }

    public boolean place(long amount) {
        return gateway.pay(amount);
    }
}`,
    concepts: ['di', 'dip', 'composition'],
  }),
  lld('iterable', 'Make a class work in for-each', 'Write class `Range implements Iterable<Integer>` (constructor: int from, int to) that yields from, from+1 … up to to-1.', {
    scope: 'type',
    post: J`int sum = 0, count = 0;
for (int x : new Range(2, 6)) { sum += x; count++; }
check(sum == 14 && count == 4, "Range(2, 6) should yield 2, 3, 4, 5");
check(!new Range(3, 3).iterator().hasNext(), "an empty range yields nothing");`,
    answer: J`public class Range implements Iterable<Integer> {
    private final int from, to;

    public Range(int from, int to) {
        this.from = from;
        this.to = to;
    }

    @Override
    public Iterator<Integer> iterator() {
        return new Iterator<>() {
            private int next = from;

            @Override
            public boolean hasNext() {
                return next < to;
            }

            @Override
            public Integer next() {
                return next++;
            }
        };
    }
}`,
    concepts: ['iteration', 'interfaces', 'nested'],
  }),
  lld('lru', 'LRU cache with LinkedHashMap', 'Write class `LruCache<K, V> extends LinkedHashMap<K, V>` (constructor: int capacity) that drops the least recently USED entry when it grows past capacity.', {
    scope: 'type',
    post: J`LruCache<String, Integer> c = new LruCache<>(2);
c.put("a", 1);
c.put("b", 2);
c.get("a");
c.put("c", 3);
check(c.containsKey("a") && c.containsKey("c") && !c.containsKey("b"), "b was used least recently, so b should be dropped");
check(c.size() == 2, "never more than 2 entries");`,
    answer: J`public class LruCache<K, V> extends LinkedHashMap<K, V> {
    private final int capacity;

    public LruCache(int capacity) {
        super(16, 0.75f, true);
        this.capacity = capacity;
    }

    @Override
    protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > capacity;
    }
}`,
    must: [['removeEldestEntry', 'removeEldestEntry']],
    concepts: ['map', 'inheritance', 'generics'],
  }),
  lld('sync-counter', 'Thread-safe counter', 'Write class `Counter` with `void increment()` and `int get()` that stays correct when many threads call increment().', {
    scope: 'type',
    post: J`Counter c = new Counter();
Thread[] ts = new Thread[8];
for (int i = 0; i < ts.length; i++) {
    ts[i] = new Thread(() -> { for (int k = 0; k < 20000; k++) c.increment(); });
    ts[i].start();
}
for (Thread t : ts) t.join();
check(c.get() == 160000, "8 threads x 20000 increments should give 160000 but gave " + c.get());`,
    answer: J`public class Counter {
    private int count;

    public synchronized void increment() {
        count++;
    }

    public synchronized int get() {
        return count;
    }
}`,
    concepts: ['sync', 'threads'],
  }),
  lld('atomic', 'AtomicLong id generator', 'Write class `IdGenerator` using AtomicLong: `long next()` returns 1, 2, 3 … safely across threads.', {
    scope: 'type',
    post: J`IdGenerator g = new IdGenerator();
check(g.next() == 1 && g.next() == 2, "ids start 1, 2");
Set<Long> ids = ConcurrentHashMap.newKeySet();
Thread[] ts = new Thread[4];
for (int i = 0; i < ts.length; i++) {
    ts[i] = new Thread(() -> { for (int k = 0; k < 5000; k++) ids.add(g.next()); });
    ts[i].start();
}
for (Thread t : ts) t.join();
check(ids.size() == 20000, "every id must be unique across threads");`,
    answer: J`public class IdGenerator {
    private final AtomicLong last = new AtomicLong();

    public long next() {
        return last.incrementAndGet();
    }
}`,
    must: [['AtomicLong', 'AtomicLong']],
    concepts: ['concurrent-collections'],
  }),
  lld('lock', 'ReentrantLock with try/finally', 'Write class `SeatLock` using a ReentrantLock: `boolean tryBook(int seat)` returns true the first time a seat is booked and false afterwards, even under threads. Unlock in finally.', {
    scope: 'type',
    post: J`SeatLock s = new SeatLock();
AtomicInteger wins = new AtomicInteger();
Thread[] ts = new Thread[8];
for (int i = 0; i < ts.length; i++) {
    ts[i] = new Thread(() -> { if (s.tryBook(7)) wins.incrementAndGet(); });
    ts[i].start();
}
for (Thread t : ts) t.join();
check(wins.get() == 1, "exactly one thread may book seat 7, but " + wins.get() + " did");
check(s.tryBook(8) && !s.tryBook(8), "another seat can be booked once");`,
    answer: J`public class SeatLock {
    private final ReentrantLock lock = new ReentrantLock();
    private final Set<Integer> booked = new HashSet<>();

    public boolean tryBook(int seat) {
        lock.lock();
        try {
            return booked.add(seat);
        } finally {
            lock.unlock();
        }
    }
}`,
    must: [['ReentrantLock', 'ReentrantLock'], ['finally', 'finally']],
    concepts: ['sync', 'concurrency-design'],
  }),
  lld('concurrent-map', 'ConcurrentHashMap counting', 'Create `ConcurrentHashMap<String, Integer> hits` and add 1 to key "home" three times, atomically, with merge.', {
    post: J`check(hits.get("home") == 3 && hits.size() == 1, "home should be 3 but got " + hits);`,
    answer: J`ConcurrentHashMap<String, Integer> hits = new ConcurrentHashMap<>();
for (int i = 0; i < 3; i++) {
    hits.merge("home", 1, Integer::sum);
}`,
    must: [['\\.merge\\(', 'merge']],
    concepts: ['concurrent-collections'],
  }),
  lld('executor', 'ExecutorService and Future', 'Create `ExecutorService pool` with 4 threads; submit a task returning 6 * 7 into `Future<Integer> f`; read it into `int answer`; shut the pool down.', {
    post: J`check(answer == 42, "answer should be 42");
check(pool.isShutdown(), "shut the pool down when you are done");`,
    answer: J`ExecutorService pool = Executors.newFixedThreadPool(4);
Future<Integer> f = pool.submit(() -> 6 * 7);
int answer = f.get();
pool.shutdown();`,
    concepts: ['executors', 'threads'],
  }),
];

const blank = (id, title, ask, source, answers, why) => ({ id: `spring-${id}`, deck: 'spring', kind: 'blank', title, ask, code: source, answers, why, concepts: [] });
const choice = (id, title, ask, options, correct, why) => ({ id: `spring-${id}`, deck: 'spring', kind: 'choice', title, ask, options, correct, why, concepts: [] });

export const SPRING_DRILLS = [
  blank('main', 'Application entry point', 'Fill in the annotation and the call that start a Spring Boot app.', J`@___
public class ShopApplication {
    public static void main(String[] args) {
        SpringApplication.___(ShopApplication.class, args);
    }
}`, [['SpringBootApplication'], ['run']], '@SpringBootApplication turns on configuration, auto-configuration and component scanning from this package down; SpringApplication.run starts the container and the embedded server.'),
  choice('boot-app', 'What @SpringBootApplication combines', '@SpringBootApplication is a shortcut for which three annotations?', ['@Configuration + @EnableAutoConfiguration + @ComponentScan', '@Component + @Service + @Repository', '@RestController + @RequestMapping + @ResponseBody', '@Bean + @Autowired + @Qualifier'], 0, 'It is @SpringBootConfiguration (a @Configuration), @EnableAutoConfiguration and @ComponentScan in one. That is why beans must live in or below the main class\'s package to be found.'),
  blank('controller-get', 'REST controller: GET by id', 'Fill in the three annotations.', J`@___
@RequestMapping("/orders")
public class OrderController {
    private final OrderService service;

    public OrderController(OrderService service) {
        this.service = service;
    }

    @___("/{id}")
    public OrderDto get(@___ Long id) {
        return service.find(id);
    }
}`, [['RestController'], ['GetMapping'], ['PathVariable']], '@RestController = @Controller + @ResponseBody (return values become JSON). @GetMapping maps the HTTP method and path; @PathVariable binds {id} from the URL.'),
  blank('controller-post', 'REST controller: POST with a body', 'Fill in the annotations and the status for "created".', J`@___("/orders")
public ResponseEntity<OrderDto> create(@Valid @___ CreateOrderRequest req) {
    OrderDto saved = service.create(req);
    return ResponseEntity.status(HttpStatus.___).body(saved);
}`, [['PostMapping'], ['RequestBody'], ['CREATED']], '@RequestBody reads the JSON body into the object; @Valid runs its validation annotations first. A successful create answers 201 Created.'),
  blank('request-param', 'Query parameters', 'Bind ?page=2&size=20 with defaults 0 and 20.', J`@GetMapping("/orders")
public List<OrderDto> list(@___(defaultValue = "0") int page,
                           @___(___ = "20") int size) {
    return service.list(page, size);
}`, [['RequestParam'], ['RequestParam'], ['defaultValue']], '@RequestParam binds a query-string value; defaultValue makes it optional. @PathVariable is for values inside the path itself.'),
  blank('service', 'Service with constructor injection', 'Fill in the stereotype annotation and the keyword that makes the dependency safe.', J`@___
public class OrderService {
    private ___ OrderRepository repo;

    public OrderService(OrderRepository repo) {
        this.repo = repo;
    }
}`, [['Service'], ['final']], 'With a single constructor Spring injects through it automatically (no @Autowired needed). A final field cannot be left unset or swapped later.'),
  choice('ctor-injection', 'Why constructor injection', 'Why is constructor injection preferred over @Autowired on a field?', ['Dependencies can be final, the class works in a plain unit test with `new`, and a missing dependency fails at startup', 'It is the only style Spring supports', 'It makes the bean a prototype instead of a singleton', 'It is faster at runtime because it avoids proxies'], 0, 'Field injection hides dependencies and needs reflection or a Spring context to test. Constructor injection makes them explicit, immutable and testable.'),
  choice('stereotypes', '@Component, @Service, @Repository', 'What does @Repository add over @Component?', ['Translation of persistence exceptions into Spring\'s DataAccessException hierarchy', 'It makes every method transactional', 'It creates the database table', 'Nothing at all; it is only a different name'], 0, '@Service is a plain marker for the business layer. @Repository also turns driver-specific exceptions into Spring\'s DataAccessException family.'),
  choice('scope', 'Default bean scope', 'What is the default scope of a Spring bean, and is it thread-safe?', ['Singleton: one instance per container, and thread safety is your job', 'Prototype: a new instance per injection, so always thread-safe', 'Request: one instance per HTTP request', 'Singleton, and Spring makes it thread-safe automatically'], 0, 'One shared instance serves every request thread. Keep beans stateless (only final dependencies); mutable fields in a singleton are a race condition.'),
  blank('config-bean', 'Declare a bean in Java config', 'Fill in the two annotations.', J`@___
public class AppConfig {
    @___
    public Clock clock() {
        return Clock.systemUTC();
    }
}`, [['Configuration'], ['Bean']], 'A @Bean method inside a @Configuration class registers its return value as a bean. Use it for classes you do not own (Clock, ObjectMapper, a client).'),
  blank('qualifier', 'Two beans of the same type', 'StripeGateway and PaypalGateway both implement PaymentGateway. Pick one by name here, and mark the default on the other.', J`public CheckoutService(@___("stripeGateway") PaymentGateway gateway) { ... }

@Component
@___
public class PaypalGateway implements PaymentGateway { ... }`, [['Qualifier'], ['Primary']], 'With two candidates and no hint Spring fails with NoUniqueBeanDefinitionException. @Qualifier picks one by name at the injection point; @Primary marks the default.'),
  blank('properties', 'Read configuration', 'Inject one property, and bind a whole group of app.* properties to a class.', J`@___("${'$'}{app.timeout-ms}")
private int timeoutMs;

@___(prefix = "app")
public class AppProperties {
    private int timeoutMs;
    private String region;
}`, [['Value'], ['ConfigurationProperties']], '@Value injects a single property. @ConfigurationProperties binds a prefix to a typed class, which is easier to validate and test.'),
  blank('profile', 'Profiles', 'This bean should exist only in the dev profile. Which property picks the active profile?', J`@Component
@___("dev")
public class FakeSmsSender implements SmsSender { ... }

# application.properties
spring.profiles.___=dev`, [['Profile'], ['active']], '@Profile registers the bean only when that profile is active; spring.profiles.active (or the SPRING_PROFILES_ACTIVE environment variable) selects it.'),
  choice('request-flow', 'Trace a request', 'GET /orders/7 arrives. In what order do these run?', ['DispatcherServlet → handler mapping finds the controller method → controller → service → repository → message converter writes JSON', 'Controller → DispatcherServlet → repository → service → JSON', 'Handler mapping → repository → service → controller → DispatcherServlet', 'Service → controller → DispatcherServlet → message converter → repository'], 0, 'DispatcherServlet is the front controller: it asks the handler mapping which method matches, calls it, and an HttpMessageConverter (Jackson) turns the return value into JSON.'),
  blank('entity', 'JPA entity', 'Fill in the annotations and the id strategy for an auto-increment column.', J`@___
@Table(name = "orders")
public class Order {
    @___
    @GeneratedValue(strategy = GenerationType.___)
    private Long id;

    private String status;
}`, [['Entity'], ['Id'], ['IDENTITY']], '@Entity maps the class to a table, @Id marks the primary key, and GenerationType.IDENTITY lets the database auto-increment it.'),
  blank('repository', 'Spring Data repository', 'Fill in the interface to extend and finish the derived query for the `status` field.', J`public interface OrderRepository extends ___<Order, Long> {
    List<Order> findBy___(String status);
}`, [['JpaRepository', 'CrudRepository'], ['Status']], 'Spring Data writes the implementation at startup. JpaRepository<Order, Long> gives save/findById/findAll; findByStatus is parsed into `where status = ?`.'),
  blank('relations', 'Entity relationships', 'An Order belongs to one Customer; a Customer has many Orders. Fill in the fetch type that avoids loading the customer every time, and the field that owns the link.', J`// in Order
@ManyToOne(fetch = FetchType.___)
@___(name = "customer_id")
private Customer customer;

// in Customer
@OneToMany(mappedBy = "___")
private List<Order> orders;`, [['LAZY'], ['JoinColumn'], ['customer']], 'The side with the foreign key (@JoinColumn) owns the relationship; mappedBy names that field on the other side. @ManyToOne is EAGER by default, so set LAZY on purpose.'),
  choice('n-plus-one', 'The N+1 query problem', 'Loading 100 orders and reading order.getCustomer().getName() for each runs 101 queries. What is the usual fix?', ['Fetch the customers in the same query: JOIN FETCH or @EntityGraph', 'Switch the relationship to FetchType.EAGER everywhere', 'Add @Transactional to the controller', 'Raise the connection pool size'], 0, 'JOIN FETCH / @EntityGraph loads the association in one query for this use case. EAGER everywhere just moves the problem to every other query.'),
  blank('transactional', 'Transaction boundary', 'Both writes must succeed or neither. Fill in the annotation.', J`@___
public void transfer(Long from, Long to, long amount) {
    accounts.debit(from, amount);
    accounts.credit(to, amount);
}`, [['Transactional']], 'Spring wraps the bean in a proxy that opens a transaction before the method and commits after it, or rolls back when a RuntimeException escapes.'),
  choice('tx-self', 'Self-invocation', 'placeOrder() (not transactional) calls this.charge(), which is @Transactional, in the same class. Does charge() run in a transaction?', ['No: the call does not go through the Spring proxy, so the annotation is ignored', 'Yes: @Transactional always applies to the annotated method', 'Yes, but only when charge() is private', 'Only if the class is annotated @Service'], 0, 'Transactions are applied by a proxy around the bean. A call on `this` skips the proxy. Move charge() to another bean or make the outer method transactional.'),
  choice('tx-rollback', 'Rollback rules', 'By default, which exceptions make @Transactional roll back?', ['RuntimeException and Error; checked exceptions commit unless rollbackFor says otherwise', 'Every exception, checked or unchecked', 'Only SQLException', 'None; you must always call rollback() yourself'], 0, 'Unchecked exceptions roll back; a checked exception commits by default. Use @Transactional(rollbackFor = Exception.class) when a checked exception must undo the work.'),
  blank('version', 'Optimistic locking', 'Two requests update the same row at once. Fill in the annotation that makes the second one fail instead of overwriting.', J`@Entity
public class Seat {
    @Id
    private Long id;

    @___
    private long version;
}`, [['Version']], 'JPA adds `where version = ?` to the update and bumps the number. The loser gets an OptimisticLockException and can retry.'),
  blank('validation', 'Request validation', 'Fill in the constraint annotations: name must have text, quantity at least 1.', J`public class CreateOrderRequest {
    @___
    private String name;

    @___(1)
    private int quantity;
}`, [['NotBlank'], ['Min']], 'The constraints run when the controller parameter has @Valid. A failure throws MethodArgumentNotValidException, which Spring answers with 400 Bad Request.'),
  blank('advice', 'Global error handling', 'Turn OrderNotFoundException into a 404 for every controller.', J`@___
public class ApiExceptionHandler {
    @___(OrderNotFoundException.class)
    @ResponseStatus(HttpStatus.___)
    public ErrorResponse notFound(OrderNotFoundException e) {
        return new ErrorResponse(e.getMessage());
    }
}`, [['RestControllerAdvice', 'ControllerAdvice'], ['ExceptionHandler'], ['NOT_FOUND']], '@RestControllerAdvice applies to every controller; @ExceptionHandler picks the exception type; the method\'s return value becomes the JSON error body.'),
  blank('mockito', 'Unit test with Mockito', 'Test OrderService without Spring: mock the repository and inject it.', J`@ExtendWith(MockitoExtension.class)
class OrderServiceTest {
    @___
    OrderRepository repo;

    @___
    OrderService service;

    @Test
    void findsAnOrder() {
        when(repo.findById(1L)).___(Optional.of(new Order()));
        assertNotNull(service.find(1L));
    }
}`, [['Mock'], ['InjectMocks'], ['thenReturn']], '@Mock creates a fake repository, @InjectMocks builds the service with it, and when(...).thenReturn(...) scripts the fake. No Spring context starts, so the test is fast.'),
  blank('webmvc-test', 'Controller slice test', 'Test only the web layer of OrderController, with the service faked.', J`@___(OrderController.class)
class OrderControllerTest {
    @Autowired
    ___ mvc;

    @MockBean
    OrderService service;

    @Test
    void returns404() throws Exception {
        mvc.perform(get("/orders/9")).andExpect(status().isNotFound());
    }
}`, [['WebMvcTest'], ['MockMvc']], '@WebMvcTest starts only the MVC layer for that controller; MockMvc sends fake HTTP requests. @SpringBootTest would start the whole application, which is slower.'),
];

// ---------- Spring drills you type and compile ----------
// Spring itself cannot run in the local runner, so these compile against stand-ins: the same annotation and type
// names, declared in the default package (no imports needed). The check reads your annotations by reflection and
// calls your code with fakes, so the syntax is real even though no container starts.
export const SPRING_LIB = J`@Retention(RetentionPolicy.RUNTIME) @interface SpringBootApplication {}
@Retention(RetentionPolicy.RUNTIME) @interface RestController {}
@Retention(RetentionPolicy.RUNTIME) @interface Controller {}
@Retention(RetentionPolicy.RUNTIME) @interface Service {}
@Retention(RetentionPolicy.RUNTIME) @interface Repository {}
@Retention(RetentionPolicy.RUNTIME) @interface Component {}
@Retention(RetentionPolicy.RUNTIME) @interface Configuration {}
@Retention(RetentionPolicy.RUNTIME) @interface Bean {}
@Retention(RetentionPolicy.RUNTIME) @interface Autowired {}
@Retention(RetentionPolicy.RUNTIME) @interface Primary {}
@Retention(RetentionPolicy.RUNTIME) @interface Qualifier { String value() default ""; }
@Retention(RetentionPolicy.RUNTIME) @interface Profile { String[] value(); }
@Retention(RetentionPolicy.RUNTIME) @interface Value { String value(); }
@Retention(RetentionPolicy.RUNTIME) @interface ConfigurationProperties { String prefix() default ""; String value() default ""; }
@Retention(RetentionPolicy.RUNTIME) @interface RequestMapping { String[] value() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface GetMapping { String[] value() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface PostMapping { String[] value() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface PutMapping { String[] value() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface DeleteMapping { String[] value() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface PathVariable { String value() default ""; }
@Retention(RetentionPolicy.RUNTIME) @interface RequestParam { String value() default ""; String name() default ""; String defaultValue() default ""; boolean required() default true; }
@Retention(RetentionPolicy.RUNTIME) @interface RequestBody {}
@Retention(RetentionPolicy.RUNTIME) @interface Valid {}
@Retention(RetentionPolicy.RUNTIME) @interface NotBlank {}
@Retention(RetentionPolicy.RUNTIME) @interface NotNull {}
@Retention(RetentionPolicy.RUNTIME) @interface Email {}
@Retention(RetentionPolicy.RUNTIME) @interface Min { long value(); }
@Retention(RetentionPolicy.RUNTIME) @interface Max { long value(); }
@Retention(RetentionPolicy.RUNTIME) @interface Transactional { boolean readOnly() default false; Class<? extends Throwable>[] rollbackFor() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface Entity {}
@Retention(RetentionPolicy.RUNTIME) @interface Table { String name() default ""; }
@Retention(RetentionPolicy.RUNTIME) @interface Id {}
@Retention(RetentionPolicy.RUNTIME) @interface Version {}
@Retention(RetentionPolicy.RUNTIME) @interface Column { String name() default ""; boolean nullable() default true; boolean unique() default false; }
@Retention(RetentionPolicy.RUNTIME) @interface GeneratedValue { GenerationType strategy() default GenerationType.AUTO; }
@Retention(RetentionPolicy.RUNTIME) @interface ManyToOne { FetchType fetch() default FetchType.EAGER; }
@Retention(RetentionPolicy.RUNTIME) @interface OneToMany { String mappedBy() default ""; FetchType fetch() default FetchType.LAZY; }
@Retention(RetentionPolicy.RUNTIME) @interface JoinColumn { String name() default ""; }
@Retention(RetentionPolicy.RUNTIME) @interface RestControllerAdvice {}
@Retention(RetentionPolicy.RUNTIME) @interface ExceptionHandler { Class<? extends Throwable>[] value() default {}; }
@Retention(RetentionPolicy.RUNTIME) @interface ResponseStatus { HttpStatus value(); }
enum GenerationType { AUTO, IDENTITY, SEQUENCE, UUID }
enum FetchType { LAZY, EAGER }
enum HttpStatus { OK, CREATED, NO_CONTENT, BAD_REQUEST, NOT_FOUND, CONFLICT, INTERNAL_SERVER_ERROR }
final class SpringApplication { static int runs; static void run(Class<?> app, String... args) { runs++; } }
interface CrudRepository<T, ID> { T save(T entity); Optional<T> findById(ID id); List<T> findAll(); void deleteById(ID id); }
interface JpaRepository<T, ID> extends CrudRepository<T, ID> {}
final class ResponseEntity<T> {
    private final HttpStatus status; private final T body;
    private ResponseEntity(HttpStatus status, T body) { this.status = status; this.body = body; }
    HttpStatus getStatusCode() { return status; }
    T getBody() { return body; }
    static <T> ResponseEntity<T> ok(T body) { return new ResponseEntity<>(HttpStatus.OK, body); }
    static BodyBuilder status(HttpStatus status) { return new BodyBuilder(status); }
    static BodyBuilder ok() { return new BodyBuilder(HttpStatus.OK); }
    static BodyBuilder notFound() { return new BodyBuilder(HttpStatus.NOT_FOUND); }
    static BodyBuilder noContent() { return new BodyBuilder(HttpStatus.NO_CONTENT); }
    static final class BodyBuilder {
        private final HttpStatus status;
        BodyBuilder(HttpStatus status) { this.status = status; }
        <T> ResponseEntity<T> body(T body) { return new ResponseEntity<>(status, body); }
        <T> ResponseEntity<T> build() { return new ResponseEntity<>(status, null); }
    }
}
final class Sp {
    static java.lang.reflect.Method method(Class<?> c, String name) {
        for (java.lang.reflect.Method m : c.getDeclaredMethods()) if (m.getName().equals(name)) { m.setAccessible(true); return m; }
        throw new IllegalStateException(c.getSimpleName() + " needs a method named " + name);
    }
    static java.lang.reflect.Field field(Class<?> c, String name) {
        try { java.lang.reflect.Field f = c.getDeclaredField(name); f.setAccessible(true); return f; }
        catch (NoSuchFieldException e) { throw new IllegalStateException(c.getSimpleName() + " needs a field named " + name); }
    }
    static boolean param(java.lang.reflect.Method m, int i, Class<? extends java.lang.annotation.Annotation> a) {
        return m.getParameterCount() > i && m.getParameters()[i].isAnnotationPresent(a);
    }
    static boolean finalFieldOf(Class<?> c, Class<?> type) {
        for (java.lang.reflect.Field f : c.getDeclaredFields()) if (f.getType() == type && java.lang.reflect.Modifier.isFinal(f.getModifiers()) && java.lang.reflect.Modifier.isPrivate(f.getModifiers())) return true;
        return false;
    }
    static boolean ctorTakes(Class<?> c, Class<?> type) {
        for (java.lang.reflect.Constructor<?> k : c.getDeclaredConstructors()) if (Arrays.asList(k.getParameterTypes()).contains(type)) return true;
        return false;
    }
}`;

const ORDER_TYPES = J`class Order {
    private Long id;
    private String status;
    Order(Long id, String status) { this.id = id; this.status = status; }
    Long getId() { return id; }
    String getStatus() { return status; }
}
record OrderDto(Long id, String status) {}
record CreateOrderRequest(String item, int quantity) {}
class OrderNotFoundException extends RuntimeException {
    OrderNotFoundException(Long id) { super("Order " + id + " not found"); }
}`;
const ORDER_SERVICE = J`interface OrderService {
    OrderDto find(Long id);
    OrderDto create(CreateOrderRequest req);
    List<OrderDto> list(int page, int size);
}`;
const FAKE_SERVICE = J`OrderService fake = new OrderService() {
    public OrderDto find(Long id) { return new OrderDto(id, "PAID"); }
    public OrderDto create(CreateOrderRequest req) { return new OrderDto(99L, req.item()); }
    public List<OrderDto> list(int page, int size) { return List.of(new OrderDto((long) page, "p" + size)); }
};`;
const ORDER_REPO = J`interface OrderRepository extends JpaRepository<Order, Long> {}
class FakeOrders implements OrderRepository {
    final Map<Long, Order> rows = new HashMap<>();
    public Order save(Order o) { rows.put(o.getId(), o); return o; }
    public Optional<Order> findById(Long id) { return Optional.ofNullable(rows.get(id)); }
    public List<Order> findAll() { return new ArrayList<>(rows.values()); }
    public void deleteById(Long id) { rows.remove(id); }
}`;

const spring = (id, after, title, ask, spec) => ({ id: `spring-w-${id}`, after: `spring-${after}`, deck: 'spring', kind: 'code', title, ask, scope: 'type', pre: '', support: '', must: [], concepts: [], lib: SPRING_LIB, ...spec, post: `${spec.fake ? `${spec.fake}\n` : ''}${spec.post}` });

const SPRING_CODE = [
  spring('main', 'main', 'Write the application class', 'Write class `ShopApplication` with the annotation that makes it a Spring Boot app, and a main method that starts it.', {
    post: J`check(ShopApplication.class.isAnnotationPresent(SpringBootApplication.class), "ShopApplication needs @SpringBootApplication");
ShopApplication.main(new String[0]);
check(SpringApplication.runs == 1, "main should call SpringApplication.run(ShopApplication.class, args)");`,
    answer: J`@SpringBootApplication
public class ShopApplication {
    public static void main(String[] args) {
        SpringApplication.run(ShopApplication.class, args);
    }
}`,
  }),
  spring('controller-get', 'controller-get', 'Write a GET endpoint', 'Write `OrderController` for the path "/orders": it gets an `OrderService` through its constructor, and `OrderDto get(Long id)` answers GET /orders/{id} with `service.find(id)`.', {
    support: `${ORDER_TYPES}\n${ORDER_SERVICE}`,
    fake: FAKE_SERVICE,
    post: J`check(OrderController.class.isAnnotationPresent(RestController.class), "the class needs @RestController");
RequestMapping rm = OrderController.class.getAnnotation(RequestMapping.class);
check(rm != null && rm.value().length == 1 && rm.value()[0].equals("/orders"), "the class needs @RequestMapping(\"/orders\")");
check(Sp.ctorTakes(OrderController.class, OrderService.class) && Sp.finalFieldOf(OrderController.class, OrderService.class), "inject OrderService through the constructor into a private final field");
java.lang.reflect.Method get = Sp.method(OrderController.class, "get");
GetMapping gm = get.getAnnotation(GetMapping.class);
check(gm != null && gm.value().length == 1 && gm.value()[0].equals("/{id}"), "get needs @GetMapping(\"/{id}\")");
check(Sp.param(get, 0, PathVariable.class), "the id parameter needs @PathVariable");
check(new OrderController(fake).get(7L).equals(new OrderDto(7L, "PAID")), "get(7) should return service.find(7)");`,
    answer: J`@RestController
@RequestMapping("/orders")
public class OrderController {
    private final OrderService service;

    public OrderController(OrderService service) {
        this.service = service;
    }

    @GetMapping("/{id}")
    public OrderDto get(@PathVariable Long id) {
        return service.find(id);
    }
}`,
  }),
  spring('controller-post', 'controller-post', 'Write a POST endpoint that answers 201', 'Write `OrderController` (constructor-injected `OrderService`) with `ResponseEntity<OrderDto> create(CreateOrderRequest req)`: it handles POST "/orders", validates and reads the JSON body, and answers 201 Created with `service.create(req)`.', {
    support: `${ORDER_TYPES}\n${ORDER_SERVICE}`,
    fake: FAKE_SERVICE,
    post: J`check(OrderController.class.isAnnotationPresent(RestController.class), "the class needs @RestController");
java.lang.reflect.Method create = Sp.method(OrderController.class, "create");
PostMapping pm = create.getAnnotation(PostMapping.class);
RequestMapping rm = OrderController.class.getAnnotation(RequestMapping.class);
String path = (rm != null && rm.value().length > 0 ? rm.value()[0] : "") + (pm != null && pm.value().length > 0 ? pm.value()[0] : "");
check(pm != null && path.equals("/orders"), "create should handle POST /orders (@PostMapping, with \"/orders\" on the method or the class)");
check(Sp.param(create, 0, RequestBody.class), "the request parameter needs @RequestBody");
check(Sp.param(create, 0, Valid.class), "the request parameter needs @Valid");
ResponseEntity<OrderDto> r = new OrderController(fake).create(new CreateOrderRequest("pen", 2));
check(r.getStatusCode() == HttpStatus.CREATED, "the response status should be CREATED (201) but was " + r.getStatusCode());
check(new OrderDto(99L, "pen").equals(r.getBody()), "the body should be service.create(req)");`,
    answer: J`@RestController
public class OrderController {
    private final OrderService service;

    public OrderController(OrderService service) {
        this.service = service;
    }

    @PostMapping("/orders")
    public ResponseEntity<OrderDto> create(@Valid @RequestBody CreateOrderRequest req) {
        return ResponseEntity.status(HttpStatus.CREATED).body(service.create(req));
    }
}`,
  }),
  spring('request-param', 'request-param', 'Write query parameters with defaults', 'Write `OrderController` (constructor-injected `OrderService`) with `List<OrderDto> list(int page, int size)` for GET "/orders": page and size come from the query string with defaults "0" and "20", and it returns `service.list(page, size)`.', {
    support: `${ORDER_TYPES}\n${ORDER_SERVICE}`,
    fake: FAKE_SERVICE,
    post: J`java.lang.reflect.Method list = Sp.method(OrderController.class, "list");
check(list.isAnnotationPresent(GetMapping.class), "list needs @GetMapping");
check(Sp.param(list, 0, RequestParam.class) && Sp.param(list, 1, RequestParam.class), "both parameters need @RequestParam");
check(list.getParameters()[0].getAnnotation(RequestParam.class).defaultValue().equals("0"), "page needs defaultValue = \"0\"");
check(list.getParameters()[1].getAnnotation(RequestParam.class).defaultValue().equals("20"), "size needs defaultValue = \"20\"");
check(new OrderController(fake).list(3, 5).equals(List.of(new OrderDto(3L, "p5"))), "list should return service.list(page, size)");`,
    answer: J`@RestController
public class OrderController {
    private final OrderService service;

    public OrderController(OrderService service) {
        this.service = service;
    }

    @GetMapping("/orders")
    public List<OrderDto> list(@RequestParam(defaultValue = "0") int page,
                               @RequestParam(defaultValue = "20") int size) {
        return service.list(page, size);
    }
}`,
  }),
  spring('service', 'service', 'Write a service with constructor injection', 'Write `OrderService`: a Spring service that gets an `OrderRepository` through its constructor. `OrderDto find(Long id)` loads the order and maps it to `new OrderDto(id, status)`, or throws `OrderNotFoundException(id)` when there is none.', {
    support: `${ORDER_TYPES}\n${ORDER_REPO}`,
    post: J`check(OrderService.class.isAnnotationPresent(Service.class), "the class needs @Service");
check(Sp.ctorTakes(OrderService.class, OrderRepository.class) && Sp.finalFieldOf(OrderService.class, OrderRepository.class), "inject OrderRepository through the constructor into a private final field");
check(OrderService.class.getDeclaredConstructors().length == 1, "one constructor is enough: Spring injects through it without @Autowired");
FakeOrders repo = new FakeOrders();
repo.save(new Order(1L, "PAID"));
OrderService s = new OrderService(repo);
check(s.find(1L).equals(new OrderDto(1L, "PAID")), "find(1) should map the stored order to an OrderDto");
boolean threw = false;
try { s.find(2L); } catch (OrderNotFoundException e) { threw = true; }
check(threw, "find of a missing id should throw OrderNotFoundException");`,
    answer: J`@Service
public class OrderService {
    private final OrderRepository repo;

    public OrderService(OrderRepository repo) {
        this.repo = repo;
    }

    public OrderDto find(Long id) {
        return repo.findById(id)
                .map(o -> new OrderDto(o.getId(), o.getStatus()))
                .orElseThrow(() -> new OrderNotFoundException(id));
    }
}`,
  }),
  spring('config-bean', 'config-bean', 'Write a @Bean method', 'Write configuration class `AppConfig` that registers a `Clock` bean (method `clock()`, returning the UTC system clock).', {
    post: J`check(AppConfig.class.isAnnotationPresent(Configuration.class), "the class needs @Configuration");
java.lang.reflect.Method m = Sp.method(AppConfig.class, "clock");
check(m.isAnnotationPresent(Bean.class), "clock() needs @Bean");
check(m.getReturnType() == Clock.class && m.invoke(new AppConfig()) != null, "clock() should return a Clock");`,
    answer: J`@Configuration
public class AppConfig {
    @Bean
    public Clock clock() {
        return Clock.systemUTC();
    }
}`,
  }),
  spring('qualifier', 'qualifier', 'Pick one of two beans', '`StripeGateway` and `PaypalGateway` both implement `PaymentGateway`. Write `CheckoutService` (a service) whose constructor asks for the bean named "stripeGateway", and write `PaypalGateway` as a component marked as the default choice (its `pay` returns true).', {
    support: J`interface PaymentGateway {
    boolean pay(long amount);
}`,
    post: J`check(CheckoutService.class.isAnnotationPresent(Service.class), "CheckoutService needs @Service");
java.lang.reflect.Constructor<?> k = CheckoutService.class.getDeclaredConstructors()[0];
Qualifier q = k.getParameterCount() == 1 ? k.getParameters()[0].getAnnotation(Qualifier.class) : null;
check(q != null && q.value().equals("stripeGateway"), "the constructor parameter needs @Qualifier(\"stripeGateway\")");
check(PaymentGateway.class.isAssignableFrom(PaypalGateway.class) && PaypalGateway.class.isAnnotationPresent(Component.class), "PaypalGateway should be a @Component implementing PaymentGateway");
check(PaypalGateway.class.isAnnotationPresent(Primary.class), "mark PaypalGateway as the default with @Primary");`,
    answer: J`@Service
public class CheckoutService {
    private final PaymentGateway gateway;

    public CheckoutService(@Qualifier("stripeGateway") PaymentGateway gateway) {
        this.gateway = gateway;
    }
}

@Component
@Primary
class PaypalGateway implements PaymentGateway {
    @Override
    public boolean pay(long amount) {
        return true;
    }
}`,
  }),
  spring('properties', 'properties', 'Bind configuration to a class', 'Write `AppProperties`, bound to every property starting with "app": fields `int timeoutMs` and `String region`, with getters and setters.', {
    post: J`ConfigurationProperties cp = AppProperties.class.getAnnotation(ConfigurationProperties.class);
check(cp != null && (cp.prefix().equals("app") || cp.value().equals("app")), "the class needs @ConfigurationProperties(prefix = \"app\")");
AppProperties p = new AppProperties();
p.setTimeoutMs(500);
p.setRegion("in");
check(p.getTimeoutMs() == 500 && p.getRegion().equals("in"), "getters and setters should read back what was set");`,
    answer: J`@ConfigurationProperties(prefix = "app")
public class AppProperties {
    private int timeoutMs;
    private String region;

    public int getTimeoutMs() {
        return timeoutMs;
    }

    public void setTimeoutMs(int timeoutMs) {
        this.timeoutMs = timeoutMs;
    }

    public String getRegion() {
        return region;
    }

    public void setRegion(String region) {
        this.region = region;
    }
}`,
  }),
  spring('entity', 'entity', 'Write a JPA entity', 'Write entity `Product` for table "products": `Long id` (primary key, auto-increment by the database), `String name`, a no-argument constructor (JPA needs one), and getters.', {
    post: J`check(Product.class.isAnnotationPresent(Entity.class), "the class needs @Entity");
Table t = Product.class.getAnnotation(Table.class);
check(t != null && t.name().equals("products"), "the class needs @Table(name = \"products\")");
java.lang.reflect.Field id = Sp.field(Product.class, "id");
check(id.isAnnotationPresent(Id.class), "id needs @Id");
GeneratedValue gv = id.getAnnotation(GeneratedValue.class);
check(gv != null && gv.strategy() == GenerationType.IDENTITY, "id needs @GeneratedValue(strategy = GenerationType.IDENTITY)");
check(java.lang.reflect.Modifier.isPrivate(id.getModifiers()) && Sp.field(Product.class, "name").getType() == String.class, "fields should be private; name is a String");
boolean noArg = false;
for (java.lang.reflect.Constructor<?> k : Product.class.getDeclaredConstructors()) noArg |= k.getParameterCount() == 0;
check(noArg, "JPA needs a no-argument constructor");
Sp.method(Product.class, "getId");
Sp.method(Product.class, "getName");`,
    answer: J`@Entity
@Table(name = "products")
public class Product {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String name;

    protected Product() {
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }
}`,
  }),
  spring('repository', 'repository', 'Write a Spring Data repository', 'Write `ProductRepository` for entity `Product` (id type Long) with two derived queries: `List<Product> findByName(String name)` and `Optional<Product> findBySku(String sku)`.', {
    support: J`class Product {}`,
    post: J`check(ProductRepository.class.isInterface(), "a Spring Data repository is an interface: Spring writes the class");
check(JpaRepository.class.isAssignableFrom(ProductRepository.class) || CrudRepository.class.isAssignableFrom(ProductRepository.class), "extend JpaRepository<Product, Long>");
check(Sp.method(ProductRepository.class, "findByName").getReturnType() == List.class, "findByName should return List<Product>");
check(Sp.method(ProductRepository.class, "findBySku").getReturnType() == Optional.class, "findBySku should return Optional<Product>");
JpaRepository<Product, Long> typed = (ProductRepository) null;`,
    answer: J`public interface ProductRepository extends JpaRepository<Product, Long> {
    List<Product> findByName(String name);

    Optional<Product> findBySku(String sku);
}`,
  }),
  spring('relations', 'relations', 'Write both sides of a relationship', 'Write entities `Customer` and `Purchase` (each with an `@Id Long id`). A Purchase belongs to one Customer: lazy, joined on column "customer_id", field `customer`. A Customer has many purchases: field `List<Purchase> purchases`, mapped by the other side.', {
    post: J`check(Customer.class.isAnnotationPresent(Entity.class) && Purchase.class.isAnnotationPresent(Entity.class), "both classes need @Entity");
check(Sp.field(Customer.class, "id").isAnnotationPresent(Id.class) && Sp.field(Purchase.class, "id").isAnnotationPresent(Id.class), "both need an @Id field named id");
java.lang.reflect.Field c = Sp.field(Purchase.class, "customer");
ManyToOne m = c.getAnnotation(ManyToOne.class);
check(m != null && m.fetch() == FetchType.LAZY, "Purchase.customer needs @ManyToOne(fetch = FetchType.LAZY)");
JoinColumn j = c.getAnnotation(JoinColumn.class);
check(j != null && j.name().equals("customer_id"), "Purchase.customer needs @JoinColumn(name = \"customer_id\")");
OneToMany o = Sp.field(Customer.class, "purchases").getAnnotation(OneToMany.class);
check(o != null && o.mappedBy().equals("customer"), "Customer.purchases needs @OneToMany(mappedBy = \"customer\")");`,
    answer: J`@Entity
public class Customer {
    @Id
    private Long id;

    @OneToMany(mappedBy = "customer")
    private List<Purchase> purchases;
}

@Entity
class Purchase {
    @Id
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_id")
    private Customer customer;
}`,
  }),
  spring('transactional', 'transactional', 'Write a transactional method', 'Write service `TransferService` (constructor-injected `Accounts`) with `void transfer(Long from, Long to, long amount)`: debit `from`, then credit `to`, so that both happen or neither does.', {
    support: J`interface Accounts {
    void debit(Long id, long amount);
    void credit(Long id, long amount);
}`,
    post: J`check(TransferService.class.isAnnotationPresent(Service.class), "the class needs @Service");
check(Sp.method(TransferService.class, "transfer").isAnnotationPresent(Transactional.class) || TransferService.class.isAnnotationPresent(Transactional.class), "transfer needs @Transactional");
List<String> calls = new ArrayList<>();
new TransferService(new Accounts() {
    public void debit(Long id, long amount) { calls.add("debit " + id + " " + amount); }
    public void credit(Long id, long amount) { calls.add("credit " + id + " " + amount); }
}).transfer(1L, 2L, 50);
check(calls.equals(List.of("debit 1 50", "credit 2 50")), "expected debit 1 50 then credit 2 50, but got " + calls);`,
    answer: J`@Service
public class TransferService {
    private final Accounts accounts;

    public TransferService(Accounts accounts) {
        this.accounts = accounts;
    }

    @Transactional
    public void transfer(Long from, Long to, long amount) {
        accounts.debit(from, amount);
        accounts.credit(to, amount);
    }
}`,
  }),
  spring('version', 'version', 'Add optimistic locking', 'Write entity `Seat`: `@Id Long id`, `boolean booked`, and a `long version` field that makes a second simultaneous update fail instead of overwriting.', {
    post: J`check(Seat.class.isAnnotationPresent(Entity.class) && Sp.field(Seat.class, "id").isAnnotationPresent(Id.class), "Seat needs @Entity and an @Id field named id");
check(Sp.field(Seat.class, "version").isAnnotationPresent(Version.class), "the version field needs @Version");
check(Sp.field(Seat.class, "booked").getType() == boolean.class, "booked is a boolean");`,
    answer: J`@Entity
public class Seat {
    @Id
    private Long id;

    private boolean booked;

    @Version
    private long version;
}`,
  }),
  spring('validation', 'validation', 'Write a validated request class', 'Write class `SignupRequest` with fields `String email` (must have text, must look like an email) and `int age` (at least 18), plus getters.', {
    post: J`java.lang.reflect.Field email = Sp.field(SignupRequest.class, "email");
check(email.isAnnotationPresent(NotBlank.class), "email needs @NotBlank");
check(email.isAnnotationPresent(Email.class), "email needs @Email");
Min min = Sp.field(SignupRequest.class, "age").getAnnotation(Min.class);
check(min != null && min.value() == 18, "age needs @Min(18)");
Sp.method(SignupRequest.class, "getEmail");
Sp.method(SignupRequest.class, "getAge");`,
    answer: J`public class SignupRequest {
    @NotBlank
    @Email
    private String email;

    @Min(18)
    private int age;

    public String getEmail() {
        return email;
    }

    public int getAge() {
        return age;
    }
}`,
  }),
  spring('advice', 'advice', 'Write a global exception handler', 'Write `ApiExceptionHandler`, applied to every controller: method `ErrorResponse notFound(OrderNotFoundException e)` turns that exception into a 404 whose body is `new ErrorResponse(e.getMessage())`.', {
    support: J`class OrderNotFoundException extends RuntimeException {
    OrderNotFoundException(Long id) { super("Order " + id + " not found"); }
}
record ErrorResponse(String message) {}`,
    post: J`check(ApiExceptionHandler.class.isAnnotationPresent(RestControllerAdvice.class), "the class needs @RestControllerAdvice");
java.lang.reflect.Method m = Sp.method(ApiExceptionHandler.class, "notFound");
ExceptionHandler eh = m.getAnnotation(ExceptionHandler.class);
check(eh != null && eh.value().length == 1 && eh.value()[0] == OrderNotFoundException.class, "notFound needs @ExceptionHandler(OrderNotFoundException.class)");
ResponseStatus rs = m.getAnnotation(ResponseStatus.class);
check(rs != null && rs.value() == HttpStatus.NOT_FOUND, "notFound needs @ResponseStatus(HttpStatus.NOT_FOUND)");
check(new ApiExceptionHandler().notFound(new OrderNotFoundException(4L)).equals(new ErrorResponse("Order 4 not found")), "the body should carry the exception's message");`,
    answer: J`@RestControllerAdvice
public class ApiExceptionHandler {
    @ExceptionHandler(OrderNotFoundException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    public ErrorResponse notFound(OrderNotFoundException e) {
        return new ErrorResponse(e.getMessage());
    }
}`,
  }),
];

// Recognise it first (fill-in), then produce it (typed): each typed drill follows the fill-in it grows out of.
const SPRING_ORDERED = SPRING_DRILLS.flatMap((d) => [d, ...SPRING_CODE.filter((c) => c.after === d.id)]);
export const SPRING_TYPED = SPRING_CODE;

export const DECKS = [
  { id: 'dsa', name: 'Java for DSA', short: 'DSA', intro: 'The collection, string and loop idioms you type in every coding round.', drills: DSA_DRILLS },
  { id: 'lld', name: 'Java for LLD', short: 'LLD', intro: 'Class, interface, enum and pattern syntax for machine-coding rounds.', drills: LLD_DRILLS },
  { id: 'spring', name: 'Spring Boot', short: 'Spring', intro: 'Annotations, wiring and request flow: fill-in and multiple choice to recognise it, then typed for real and compiled against stand-in Spring annotations.', drills: SPRING_ORDERED },
];
export const ALL_DRILLS = DECKS.flatMap((d) => d.drills);
export const DRILL_BY_ID = Object.fromEntries(ALL_DRILLS.map((d) => [d.id, d]));
