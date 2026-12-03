// The study-plan curriculum: Java Essentials → Java DSA → LLD → Spring Boot, plus Java topics deferred until an
// exercise needs them. Every topic id from plan version 1 still exists (progress is keyed by it). Pure data.
//
// Topic: { id, title, why (the goal), apply (what you must be able to do), prereqs, concepts (prep/concepts.js ids),
//          bridge?: [[C++, Java]], diffs?: [string], syntax?: { code, purpose, cpp, usage, mistake }, when? (deferred) }

const T = (id, title, why, apply, prereqs = [], concepts = [], extra = {}) => ({ id, title, why, apply, prereqs, concepts, ...extra });

export const TRACKS = [
  {
    id: 'java-essentials', name: 'Java Essentials', short: 'Java', step: 1,
    tagline: 'Syntax for DSA and LLD',
    intro: 'Just enough Java to solve DSA problems and implement classes. static, final, Comparator and PriorityQueue come when the first exercise needs them; Streams, concurrency and JVM internals are deferred.',
    approach: 'Explain the syntax, compare it with C++, then ask me to reconstruct it from memory.',
    topics: [
      T('java-basics', 'Java basics: types, operators, conditions', 'Write variables, primitive types, operators and conditions without hesitating.', 'Translate a short C++ function body into Java; know int vs long overflow and integer division.', [], ['types', 'operators', 'control'], {
        bridge: [['int, long long', 'int, long'], ['bool', 'boolean'], ['auto x = 5;', 'var x = 5; (local variables only)'], ['cout << x', 'System.out.println(x)']],
        diffs: ['Java has no unsigned types; long is always 64-bit.', 'Integer division truncates as in C++; overflow wraps silently.', 'A condition must be a boolean: if (n) does not compile.'],
        syntax: { code: 'long total = 0;\nfor (int i = 0; i < n; i++) total += a[i];', purpose: 'Accumulate without int overflow', cpp: 'long long total = 0;', usage: 'Sums, counters, prefix sums', mistake: 'Using int for a sum of many ints and overflowing.' },
      }),
      T('methods', 'Methods: parameters, returns, overloading', 'Declare methods with clear parameters and return types.', 'Write static helper methods and overloads; know that Java passes references by value.', ['java-basics'], ['methods', 'scope'], {
        bridge: [['int f(int x)', 'static int f(int x)'], ['void g(vector<int>& v)', 'void g(int[] v)  // the array object is shared'], ['default arguments', 'overloads instead']],
        diffs: ['Everything is pass-by-value; for objects the value is a reference, so callers see mutations but not reassignment.', 'No default arguments and no references to primitives.'],
        syntax: { code: 'static int max(int a, int b) { return a > b ? a : b; }', purpose: 'Reusable logic with a typed contract', cpp: 'int max(int a, int b)', usage: 'Helpers inside a Solution class', mistake: 'Expecting a reassigned parameter to change the caller\'s variable.' },
      }),
      T('java-arrays-strings', 'Arrays, String & StringBuilder', 'Use arrays, immutable Strings and StringBuilder fluently.', 'Build and compare strings, index characters, and size arrays without fighting syntax.', ['java-basics'], ['arrays', 'strings'], {
        bridge: [['int a[n];', 'int[] a = new int[n];'], ['vector<vector<int>> g(n, vector<int>(m))', 'int[][] g = new int[n][m];'], ['s[i]', 's.charAt(i)'], ['s += c; (mutable)', 'StringBuilder sb; sb.append(c);'], ['s1 == s2', 's1.equals(s2)']],
        diffs: ['Strings are immutable: += in a loop copies every time.', '== on Strings compares references, not text.', 'Arrays know their length (a.length) and are zero-filled.'],
        syntax: { code: 'StringBuilder sb = new StringBuilder();\nfor (char c : s.toCharArray()) sb.append(c);\nString out = sb.toString();', purpose: 'Build a string in O(n)', cpp: 'std::string with push_back', usage: 'Reversing, joining, building output', mistake: 'Comparing strings with ==.' },
      }),
      T('classes', 'Classes, objects & fields', 'Model a domain concept as state plus behaviour.', 'Write a small class with fields and methods; explain the difference between a reference and the object it points to.', ['methods'], ['classes'], {
        bridge: [['struct/class on the stack', 'every object is on the heap, reached by a reference'], ['Wallet w; (an object)', 'Wallet w; (a null reference until new)'], ['w.deposit(5) / p->deposit(5)', 'w.deposit(5)']],
        diffs: ['Variables of class type hold references; assignment copies the reference, not the object.', 'There is no destructor; the garbage collector frees unreachable objects.'],
        syntax: { code: 'Wallet a = new Wallet("w1");\nWallet b = a;   // same object\nb.deposit(100); // a sees it', purpose: 'Create objects and share references', cpp: 'Wallet* b = a;', usage: 'Every domain object', mistake: 'Thinking b = a copies the object.' },
      }),
      T('constructors', 'Constructors, this & initialization', 'Create valid objects and establish invariants at construction time.', 'Write constructors that reject invalid input; use this(...) and final fields.', ['classes'], ['constructors'], {
        bridge: [['Wallet(string id) : id(id) {}', 'Wallet(String id) { this.id = id; }'], ['delegating constructor', 'this(...) as the first statement'], ['const member', 'final field, assigned exactly once']],
        diffs: ['No initializer lists; fields get default values (0, false, null) before the constructor runs.', 'A class with any constructor loses the implicit no-arg one.'],
        syntax: { code: 'Wallet(String id, long paise) {\n  if (paise < 0) throw new IllegalArgumentException("negative");\n  this.id = id;\n  this.paise = paise;\n}', purpose: 'Never let an invalid object exist', cpp: 'constructor with validation', usage: 'Entities and value objects', mistake: 'Writing a "constructor" with a return type, which makes it a method.' },
      }),
      T('access', 'Encapsulation & access modifiers', 'Protect state and expose intentional operations.', 'Choose private, package-private, protected and public without defaulting to getters and setters.', ['classes'], ['encapsulation'], {
        bridge: [['private: / public: sections', 'a modifier on every member'], ['(no equivalent)', 'package-private: no modifier at all']],
        diffs: ['The default (no modifier) is package-private, not private.', 'protected also opens access to the whole package.'],
      }),
      T('interfaces', 'Inheritance, interfaces & overriding', 'Define contracts and override behaviour without coupling callers to concrete types.', 'Model PaymentMethod as an interface with two implementations; use @Override.', ['classes', 'constructors'], ['inheritance', 'interfaces', 'abstract', 'polymorphism'], {
        bridge: [['class Card : public PaymentMethod', 'class Card implements PaymentMethod'], ['virtual void pay() = 0;', 'void pay(); (in an interface)'], ['virtual by opt-in', 'every instance method is virtual']],
        diffs: ['Single class inheritance, many interfaces.', 'All non-static, non-private methods are overridable unless final.'],
      }),
      T('composition', 'Composition & constructor injection', 'Build behaviour by wiring collaborators rather than growing inheritance trees.', 'Give a service a dependency through its constructor and explain why.', ['interfaces', 'constructors'], ['composition', 'di']),
      T('collections', 'Collections: List, Set, Map, Queue, Deque', 'Choose a collection by access pattern, uniqueness and ordering.', 'Pick and use ArrayList, HashSet, HashMap, ArrayDeque for a stated requirement.', ['classes', 'java-arrays-strings'], ['list', 'set', 'map', 'queue'], {
        bridge: [['vector<int>', 'ArrayList<Integer>'], ['unordered_map<int,int>', 'HashMap<Integer, Integer>'], ['unordered_set<int>', 'HashSet<Integer>'], ['stack<int> / queue<int>', 'ArrayDeque<Integer> (push/pop, offer/poll)'], ['map<int,int> (ordered)', 'TreeMap<Integer, Integer>']],
        diffs: ['Collections hold references, so int becomes Integer (autoboxing).', 'map.get(k) returns null for a missing key; use getOrDefault.', 'Avoid Stack and Vector; ArrayDeque is the stack and the queue.'],
        syntax: { code: 'Map<Integer, Integer> freq = new HashMap<>();\nfor (int x : a) freq.merge(x, 1, Integer::sum);', purpose: 'Count occurrences', cpp: 'unordered_map<int,int> freq; freq[x]++;', usage: 'Frequency counting, indexing, lookup', mistake: 'freq.put(x, freq.get(x) + 1) throws NullPointerException for a new key.' },
      }),
      T('generics', 'Generics: List<T>, Map<K,V>', 'Read and use generic types without losing type safety.', 'Read and write List<T> and Map<K,V> signatures and a small generic method. Bounds and wildcards come later.', ['classes', 'collections'], ['generics'], {
        bridge: [['template<class T> T first(vector<T>& v)', 'static <T> T first(List<T> v)'], ['vector<int>', 'List<Integer> (no primitives as type arguments)']],
        diffs: ['Type arguments must be reference types.', 'Generics are erased at runtime: no new T().'],
      }),
      T('equality', 'equals, hashCode & object identity', 'Make equality correct, especially for map keys and set members.', 'Implement value equality, explain the equals/hashCode contract, and predict == vs equals.', ['classes', 'access'], ['equals-hashcode'], {
        bridge: [['operator== (you define it)', 'equals(Object) + hashCode()'], ['pointer comparison p == q', 'reference comparison a == b']],
        diffs: ['== on objects compares identity; equals compares value only if the class overrides it.', 'Override equals without hashCode and HashSet/HashMap break.', 'Integer == Integer is only reliable between -128 and 127.'],
      }),
      T('errors-null', 'Exceptions & enums', 'Represent failures and fixed sets of states deliberately.', 'Throw and catch the right exception; replace status strings with an enum; avoid swallowed exceptions.', ['classes'], ['exceptions', 'enums-records', 'npe'], {
        bridge: [['throw std::invalid_argument("x")', 'throw new IllegalArgumentException("x")'], ['enum class State { A, B }', 'enum State { A, B } (a full class, can have fields)']],
        diffs: ['Checked exceptions must be declared or caught.', 'null is the usual failure source; validate inputs at the boundary.'],
      }),
    ],
  },
  {
    id: 'java-dsa', name: 'Java DSA', short: 'DSA', step: 2,
    tagline: 'Transfer C++ problem-solving into Java',
    intro: 'Translate your C++ DSA ability into idiomatic, reliable Java.',
    approach: 'Solve a familiar problem in C++, translate it into Java, name the Java-specific mistakes, then solve a similar problem independently in Java.',
    topics: [
      T('arrays-strings', 'Arrays & strings', 'Write Java array and string solutions fluently.', 'Translate vector/string loops from C++ and build strings efficiently.', ['java-arrays-strings'], ['arrays', 'strings']),
      T('arraylist', 'ArrayList & iteration', 'Use dynamic arrays, indexes and iterators correctly.', 'Translate common vector operations and choose indexed vs enhanced loops.', ['arrays-strings', 'collections'], ['list', 'iteration'], {
        bridge: [['v.push_back(x)', 'list.add(x)'], ['v[i]', 'list.get(i)'], ['v.size()', 'list.size()'], ['v.erase(v.begin()+i)', 'list.remove(i)  // index, not value']],
        diffs: ['list.remove(int) removes by index; list.remove(Integer.valueOf(x)) removes by value.', 'Modifying a list inside a for-each loop throws ConcurrentModificationException.'],
      }),
      T('hashmap-dsa', 'HashMap & HashSet', 'Implement frequency counting, indexing, membership and deduplication.', 'Translate unordered_map/unordered_set patterns from C++.', ['arraylist', 'equality'], ['map', 'set'], {
        bridge: [['m[k]++', 'm.merge(k, 1, Integer::sum)'], ['m.count(k)', 'm.containsKey(k)'], ['s.insert(x)', 's.add(x)  // returns false if present']],
        diffs: ['m.get(k) is null for a missing key; m[k] in C++ inserts a default.', 'Keys need correct equals and hashCode.'],
      }),
      T('sorting-dsa', 'Sorting & comparators', 'Sort primitives and objects with safe, concise comparators.', 'Use Arrays.sort, List.sort and Comparator.comparing.', ['arraylist'], ['compare'], {
        bridge: [['sort(v.begin(), v.end())', 'Collections.sort(list) or list.sort(null)'], ['sort(..., greater<int>())', 'list.sort(Comparator.reverseOrder())'], ['pair<int,int>', 'int[] or a small record'], ['custom comparator lambda', 'Comparator.comparingInt(p -> p[0])']],
        diffs: ['Arrays.sort on int[] cannot take a comparator; use Integer[] or sort then reverse.', 'Never compare with a - b on large values: overflow; use Integer.compare.'],
      }),
      T('binary-search', 'Binary search', 'Maintain correct search invariants and boundary conditions.', 'Implement lower bound, upper bound and answer-space search.', ['arrays-strings']),
      T('two-pointers', 'Two pointers', 'Reduce nested scans with sorted order or moving pointers.', 'Recognise and implement common pair and subarray pointer patterns.', ['arrays-strings', 'sorting-dsa']),
      T('sliding-window', 'Sliding window', 'Maintain a window incrementally instead of recomputing every range.', 'Implement fixed and variable windows with a frequency map.', ['hashmap-dsa', 'two-pointers']),
      T('stack-deque', 'Stack & deque', 'Use Deque for LIFO and monotonic structures.', 'Translate stack patterns; implement next greater element and window maximum.', ['arraylist'], ['queue'], {
        bridge: [['stack<int> st; st.push(x); st.top(); st.pop();', 'Deque<Integer> st = new ArrayDeque<>(); st.push(x); st.peek(); st.pop();'], ['deque<int>', 'ArrayDeque<Integer> (offerFirst/offerLast, pollFirst/pollLast)']],
        diffs: ['ArrayDeque does not accept null.', 'pop() on an empty deque throws; poll() returns null.'],
      }),
      T('queue-bfs', 'Queue & BFS', 'Process nodes or states level by level.', 'Implement BFS with ArrayDeque and a visited set.', ['hashmap-dsa', 'stack-deque'], ['queue'], {
        bridge: [['queue<int> q; q.push(x); q.front(); q.pop();', 'Queue<Integer> q = new ArrayDeque<>(); q.offer(x); q.peek(); q.poll();']],
      }),
      T('heap-dsa', 'Heaps & PriorityQueue', 'Maintain the smallest or largest item efficiently.', 'Translate C++ priority_queue and implement top-k patterns.', ['sorting-dsa'], ['queue'], {
        bridge: [['priority_queue<int> (max-heap)', 'new PriorityQueue<>(Comparator.reverseOrder())'], ['priority_queue<int, vector<int>, greater<int>>', 'new PriorityQueue<>() (min-heap by default)']],
        diffs: ['Java\'s PriorityQueue is a MIN-heap by default; C++\'s is a max-heap.', 'Iterating a PriorityQueue is not in priority order; poll() is.'],
      }),
      T('recursion-backtracking', 'Recursion & backtracking', 'Model decisions as a tree and undo state safely.', 'Write base cases, choose-explore-unchoose and avoid shared-state bugs.', ['arrays-strings']),
      T('linked-list', 'Linked lists & references', 'Manipulate node references and reason about aliasing.', 'Reverse a list, find a midpoint and detect a cycle.', ['classes'], [], {
        bridge: [['ListNode* p = head;', 'ListNode p = head;'], ['p->next', 'p.next'], ['nullptr', 'null']],
        diffs: ['No pointer arithmetic; references only point at whole objects.', 'No delete: unlinked nodes are garbage-collected.'],
      }),
      T('trees', 'Trees', 'Represent recursive structures and traverse them correctly.', 'Implement DFS traversals, level order and common tree recursion.', ['recursion-backtracking', 'queue-bfs']),
      T('graphs', 'Graphs', 'Represent adjacency lists and explore graph states.', 'Build List<List<Integer>>, handle visited state and disconnected graphs.', ['hashmap-dsa', 'queue-bfs', 'recursion-backtracking'], [], {
        bridge: [['vector<vector<int>> adj(n);', 'List<List<Integer>> adj = new ArrayList<>(); for (...) adj.add(new ArrayList<>());'], ['vector<bool> seen(n)', 'boolean[] seen = new boolean[n];']],
      }),
      T('dp', 'Dynamic programming', 'Turn repeated subproblems into memoized or tabulated solutions.', 'Identify state, transition, base cases and iteration order.', ['recursion-backtracking'], [], {
        bridge: [['vector<long long> dp(n+1, -1)', 'long[] dp = new long[n + 1]; Arrays.fill(dp, -1);'], ['memset(dp, -1, sizeof dp)', 'Arrays.fill (one dimension at a time)']],
      }),
    ],
  },
  {
    id: 'lld', name: 'Low-Level Design', short: 'LLD', step: 3,
    tagline: 'Design and implement object-oriented systems',
    intro: 'Turn requirements into coherent objects, contracts and behaviours without forcing patterns.',
    approach: 'Understand the requirements, model the objects, assign responsibilities, implement, then evolve the design when a requirement changes.',
    topics: [
      T('requirements', 'Requirements & use cases', 'Separate core behaviour, constraints and out-of-scope requirements.', 'Turn a short problem statement into explicit use cases and assumptions.', [], ['requirements']),
      T('domain-model', 'Domain modelling', 'Identify entities, value objects, services and ownership from behaviour.', 'Assign each operation to the object that owns the invariant.', ['requirements', 'classes'], ['entities']),
      T('relationships-lld', 'Relationships & object lifecycle', 'Choose association, composition and aggregation by ownership and lifecycle.', 'Explain who creates, owns, references and deletes a related object.', ['domain-model'], ['relationships']),
      T('api-contracts', 'Method contracts & API design', 'Design clear method names, parameters, return types and failure behaviour.', 'Define a small class API before writing the implementation.', ['domain-model'], ['api-design']),
      T('invariants', 'State transitions & invariants', 'Keep domain objects valid across every operation.', 'Model payment or booking states and reject invalid transitions.', ['domain-model', 'api-contracts'], ['state-machine']),
      T('srp-ocp', 'SRP & OCP', 'Keep responsibilities cohesive and make likely variation explicit.', 'Refactor a class with several reasons to change; extend without speculative abstractions.', ['domain-model', 'api-contracts'], ['srp', 'ocp']),
      T('dip-lsp-isp', 'DIP, LSP & ISP', 'Use abstractions only when they improve substitution and dependency direction.', 'Spot a misleading interface or a subtype that breaks its contract.', ['interfaces', 'composition', 'srp-ocp'], ['dip', 'lsp', 'isp']),
      T('strategy-state', 'Strategy & State patterns', 'Separate interchangeable algorithms from state-dependent behaviour.', 'Choose between Strategy and State with a pricing or order example.', ['invariants', 'srp-ocp'], ['pat-strategy', 'pat-state']),
      T('observer-factory', 'Observer & Factory patterns', 'Decouple event subscribers and object creation where it helps.', 'Explain the trade-offs; add a pattern only under a real change pressure.', ['interfaces', 'dip-lsp-isp'], ['pat-observer', 'pat-factory']),
      T('error-design', 'Validation & error design', 'Make invalid operations and failure paths explicit and testable.', 'List edge cases before coding and choose where validation belongs.', ['api-contracts', 'invariants'], ['edge-cases']),
      T('concurrency-lld', 'Concurrency & consistency', 'Protect invariants when requests arrive at the same time.', 'Reason about double booking, duplicate payment and atomic state changes.', ['invariants', 'concurrency-java'], ['concurrency-design']),
      T('testing-lld', 'Behavioural testing', 'Test behaviour, invariants and collaboration without over-mocking.', 'Write a small set of example-based tests and find the useful seams.', ['api-contracts', 'error-design']),
    ],
  },
  {
    id: 'spring', name: 'Spring Boot', short: 'Spring', step: 4,
    tagline: 'Build production-style backend services',
    intro: 'From plain Java objects to a real Spring application, learning what the framework does at each step.',
    approach: 'Show the plain-Java version first, then what Spring automates, then trace the real request or startup flow.',
    topics: [
      T('spring-bridge', 'Plain Java → Spring Boot', 'Understand which problems Spring solves and what stays ordinary Java.', 'Map your existing service and controller experience to a Spring application.', ['composition']),
      T('ioc-container', 'IoC container & ApplicationContext', 'Understand how Spring creates, configures and wires application objects.', 'Trace startup from component scanning to usable beans.', ['spring-bridge', 'composition']),
      T('spring-beans', 'Beans & lifecycle', 'Understand bean registration, lifecycle callbacks and singleton scope.', 'Explain what a bean is and why singleton does not mean thread-safe.', ['ioc-container']),
      T('spring-di', 'Constructor injection', 'Use constructor injection and understand dependency resolution.', 'Trace a controller → service → repository dependency graph.', ['ioc-container', 'interfaces'], ['di']),
      T('spring-config', 'Configuration & profiles', 'Keep environment-specific configuration outside business logic.', 'Use typed configuration and profiles without hardcoding secrets.', ['spring-beans']),
      T('spring-mvc', 'Spring MVC request lifecycle', 'Follow an HTTP request through DispatcherServlet, controller and response conversion.', 'Connect route and controller concepts from Express or Rails to Spring MVC.', ['spring-di']),
      T('spring-dto', 'DTOs & validation', 'Separate transport models from domain and persistence models.', 'Validate incoming requests and never expose JPA entities as the API contract.', ['spring-mvc', 'errors-null']),
      T('spring-errors', 'Exception handling', 'Convert known application failures into predictable HTTP responses.', 'Use controller advice and structured error responses without swallowing exceptions.', ['spring-mvc', 'spring-dto']),
      T('spring-jpa', 'JPA & repositories', 'Understand object-relational mapping and the persistence context.', 'Trace save and find; distinguish entity state from database rows.', ['spring-di', 'spring-dto']),
      T('spring-relations', 'Entity relationships & fetching', 'Model relationships without query explosions or lifecycle confusion.', 'Choose owning sides, cascade and fetch behaviour deliberately.', ['spring-jpa', 'relationships-lld']),
      T('spring-tx', 'Transactions & propagation', 'Understand transaction boundaries, rollback rules and proxy-based behaviour.', 'Explain what happens when a service method calls another transactional method.', ['spring-jpa', 'invariants']),
      T('spring-concurrency', 'Concurrency, locking & idempotency', 'Protect correctness under concurrent requests and retries.', 'Design a safe wallet transfer using DB constraints and transactions.', ['spring-tx', 'concurrency-lld'], ['concurrency-design']),
      T('spring-testing', 'JUnit, Mockito & Spring testing', 'Choose unit, slice and integration tests by what needs proving.', 'Test service logic, controller behaviour and persistence separately.', ['spring-mvc', 'spring-jpa']),
      T('spring-capstone', 'Layered Spring Boot capstone', 'Combine controller, service, repository, transaction and test boundaries.', 'Implement one end-to-end wallet use case with explicit invariants.', ['spring-errors', 'spring-tx', 'spring-testing']),
    ],
  },
  {
    id: 'java-later', name: 'Java: learn when needed', short: 'Later', step: 0, deferred: true,
    tagline: 'Deferred, not deleted',
    intro: 'Kept from the first curriculum. None of these blocks DSA or LLD: each becomes a short lesson when an exercise first needs it (it then shows up as a prerequisite).',
    approach: 'Teach only the part the current exercise needs, compared with C++ where it helps.',
    topics: [
      T('polymorphism', 'Polymorphism & overriding in depth', 'Call behaviour through a stable type while implementations vary.', 'Add a new payment or pricing strategy without changing the caller.', ['interfaces'], ['polymorphism'], { when: 'Covered by Inheritance & interfaces; revisit for Strategy and State.' }),
      T('static-final', 'static, final & constants', 'Understand class-level state, non-reassignable references and constants.', 'Spot shared mutable static state; explain why final does not make an object immutable.', ['classes'], ['static'], { when: 'Your first DSA helper or constant needs it.' }),
      T('enum-record', 'Enums with fields & records', 'Represent closed sets of values and simple data carriers clearly.', 'Use records for value-shaped data such as a pair in DSA.', ['classes'], ['enums-records'], { when: 'You need a pair or a value object.' }),
      T('immutability', 'Immutability & defensive copying', 'Prevent accidental state changes.', 'Protect a collection field from external mutation.', ['constructors', 'access'], ['immutability'], { when: 'An LLD class exposes a collection.' }),
      T('maps-sets', 'HashMap & HashSet internals', 'Understand hashing, buckets and key equality.', 'Explain why a mutable key breaks a HashMap.', ['collections', 'equality'], ['map', 'set'], { when: 'A map behaves unexpectedly.' }),
      T('queues-heaps', 'Queue, Deque & PriorityQueue API', 'Model FIFO, double-ended and priority retrieval.', 'Choose ArrayDeque vs LinkedList vs PriorityQueue.', ['collections', 'generics'], ['queue'], { when: 'DSA Stack & deque or Heaps.' }),
      T('sorting', 'Comparable & Comparator in depth', 'Define natural and use-case-specific orderings safely.', 'Sort domain objects by several fields; avoid comparator overflow.', ['generics', 'collections'], ['compare'], { when: 'DSA Sorting & comparators.' }),
      T('money-time', 'BigDecimal & java.time', 'Avoid floating-point money errors and fragile date handling.', 'Represent money and time safely in the wallet.', ['classes'], [], { when: 'The wallet needs real amounts or dates.' }),
      T('lambdas-streams', 'Lambdas & Streams', 'Use functional syntax where it improves clarity, not as a default.', 'Read map/filter/collect and rewrite a stream as a loop when clearer.', ['collections', 'generics'], ['lambdas', 'streams'], { when: 'You read Spring or library code that uses them.' }),
      T('concurrency-java', 'Java concurrency foundations', 'Understand shared state, races, synchronization and concurrent collections.', 'Identify a check-then-act race and explain a basic locking strategy.', ['collections', 'immutability'], ['sync', 'concurrent-collections'], { when: 'LLD Concurrency & consistency.' }),
    ],
  },
];

/** The learning path (deferred topics are reachable but not a step). */
export const PATH = TRACKS.filter((t) => !t.deferred);

/** How Claude's teaching changes from stage to stage. */
export const STAGE_BEHAVIOUR = {
  'java-essentials': 'Explain the syntax, compare it with the C++ I already know, and ask reconstruction questions. Example opener: "What is the difference between a Java object reference and the object itself?"',
  'java-dsa': 'Start from the pattern I know in C++, then require an independent Java implementation. Example: "You know unordered_map in C++. Implement frequency counting with a Java HashMap."',
  lld: 'Ask design questions, challenge which object owns each responsibility, and evolve the requirements. Example: "A wallet supports deposits and withdrawals. Which object owns the balance invariant?"',
  spring: 'Show the plain-Java version first, then explain what Spring does internally, then trace the real flow. Example: "Trace how an HTTP request reaches WalletService and how Spring resolved its dependencies."',
  'java-later': 'Teach only the slice the current exercise needs, compared with C++ where it helps.',
};

/** The recurring project: one domain that grows with what you know. needs: topics that should reach Reproduce first. */
export const CAPSTONE = [
  { id: 'w1', title: 'Wallet class', track: 'java-essentials', needs: ['classes', 'constructors', 'access'], task: 'Create a Wallet with an id and a balance in paise. deposit and withdraw keep the balance valid (no negative balance, no negative amounts).' },
  { id: 'w2', title: 'Transactions in collections', track: 'java-essentials', needs: ['collections', 'generics', 'equality'], task: 'Record every deposit and withdrawal as a Transaction in a List, and look transactions up by id with a Map.' },
  { id: 'w3', title: 'Search and rank activity', track: 'java-dsa', needs: ['hashmap-dsa', 'sorting-dsa', 'heap-dsa'], task: 'Find transactions by id, total amounts per day, and return the top-k largest transactions.' },
  { id: 'w4', title: 'Separate the objects', track: 'java-essentials', needs: ['interfaces', 'composition'], task: 'Split Wallet, Account, Transaction and PaymentMethod (card, UPI) so each owns one responsibility.' },
  { id: 'w5', title: 'Deposits, withdrawals, transfers', track: 'lld', needs: ['domain-model', 'invariants', 'api-contracts'], task: 'Design transfers between wallets with a transaction state machine (PENDING, SUCCEEDED, FAILED, REVERSED).' },
  { id: 'w6', title: 'Idempotency & concurrency', track: 'lld', needs: ['concurrency-lld', 'error-design'], task: 'Make transfers idempotent by key, keep concurrent withdrawals from overdrawing, and handle partial failure.' },
  { id: 'w7', title: 'Wallet APIs in Spring', track: 'spring', needs: ['spring-mvc', 'spring-di', 'spring-jpa'], task: 'Expose wallet APIs with a controller, a WalletService and a repository with persistence.' },
  { id: 'w8', title: 'Backend capstone', track: 'spring', needs: ['spring-tx', 'spring-testing', 'spring-capstone'], task: 'A layered service with transactional transfers, request validation and automated tests.' },
];
