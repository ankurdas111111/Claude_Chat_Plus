// The common javac and runtime errors in plain words, shown under the real message with no click and no hint
// cost. Handwritten on purpose: curated explanations beat both the stock message and AI-written ones
// (Santos & Becker 2024); short, low-jargon text reads best (Becker et al., CHI 2021). Pure
// (test/unit/java-errors.test.mjs).

/** [pattern, plain words] in order: the first match wins; $1… are the pattern's groups. @type {[RegExp, string][]} */
const COMPILE = [
  [/cannot find symbol/, 'Java does not know this name here. Usually a typo or different capitalisation, a missing import, or a variable declared inside another { } block, so it is out of scope.'],
  [/incompatible types: possible lossy conversion from (\w+) to (\w+)/, 'A $1 value is going into $2, which can lose information (decimals or large values). Say it on purpose with a cast, ($2) value, or use a wider type.'],
  [/incompatible types: (.+?) cannot be converted to (.+)/, 'The value is $1, but this place needs $2. Check the variable or return type, or convert it (for example Integer.parseInt for text to int).'],
  [/missing return statement/, 'The method promises a return value, but some path ends without a return. Every if/else branch, and the code after a loop, must return something.'],
  [/'?;'? expected/, 'Java expected a ; to end a statement here. The missing ; is often at the end of the line before.'],
  [/reached end of file while parsing/, 'A { is never closed: one } is missing, usually at the end of a method or the class.'],
  [/method does not override or implement a method from a supertype/, '@Override says this method replaces one from a parent class or interface, but no parent has a method with exactly this name and these parameter types. Check the spelling and parameters, and that the class extends or implements the right type.'],
  [/(\w+) is not abstract and does not override abstract method (\w+)\((.*?)\) in (\w+)/, '$1 extends or implements $4 but has no $2($3) yet. Add that method with the same parameters, or make $1 abstract.'],
  [/non-static (variable|method) (\S+?)(?:\(.*?\))? cannot be referenced from a static context/, 'main and other static methods belong to the class, not to an object, so they cannot use the $1 $2 directly. Create an object first (new …) or make $2 static.'],
  [/variable (\w+) might not have been initialized/, '$1 can be read before it gets a value on some path. Give it a value when you declare it, or in every branch before it is used.'],
  [/variable (\w+) is already defined/, 'There are two variables named $1 in the same scope. Rename one, or reuse the first by dropping the type ($1 = … instead of int $1 = …).'],
  [/cannot assign a value to final variable (\w+)/, '$1 is final, so it can be set only once. Remove final, or use a new variable.'],
  [/unreachable statement/, 'This line can never run: a return, break, continue or throw always happens before it. Move it or delete it.'],
  [/unreported exception (\S+?);? must be caught or declared to be thrown/, '$1 is a checked exception, so Java makes you handle it: wrap the call in try/catch, or add throws $1 to the method.'],
  [/class (\w+) is public, should be declared in a file named (\S+)/, 'A public class must live in a file with its name. Rename the file to $2, or the class to match the file.'],
  [/(\S+) is abstract; cannot be instantiated/, '$1 is abstract (or an interface), so new $1(…) is not allowed. Create an object of a concrete class that extends or implements it.'],
  [/constructor (\w+) in class (\S+) cannot be applied to given types/, 'new $1(…) gets arguments that match none of its constructors. Compare them with the constructor\'s parameters. Once a class has a constructor of its own, the empty new $1() is gone unless you write it.'],
  [/method (\w+) in (?:class|interface|enum|record) (\S+) cannot be applied to given types/, '$1 is called with the wrong number or types of arguments. Compare the call with the method\'s parameter list.'],
  [/'else' without 'if'/, 'This else has no if right before it. Often a ; right after if (…) or a misplaced } split them apart.'],
  [/bad operand types? for (?:binary|unary) operator '(.+?)'/, 'The operator $1 cannot be used with these types, for example && on numbers or < on Strings. Check the type of each side.'],
  [/(\w+) cannot be dereferenced/, '$1 is a primitive, so it has no methods or fields: .length(), .equals() and the like do not work on it. Use the value directly, or a wrapper type or String if you need methods.'],
  [/array required, but (\S+) found/, '[index] is used on $1, which is not an array. For a String use charAt(i), for a List use get(i).'],
  [/incomparable types/, 'These two types can never be equal, so comparing them with == is a mistake.'],
  [/(\S+) has private access in (\S+)/, '$1 is private inside $2, so other classes cannot use it. Go through a public method (a getter), or change its access.'],
  [/missing method body, or declare abstract/, 'The method ends with ; instead of a { } body. Add the body, or mark it abstract in an abstract class.'],
  [/unclosed string literal/, 'A string is missing its closing ".'],
  [/class, interface, enum,? or record expected/, 'There is code outside any class, usually because an extra } closed the class too early.'],
  [/not a statement/, 'This line works out a value but does nothing with it (like x + 1; or a == b;). Assign it, print it, or use = where you meant to assign.'],
  [/illegal start of (?:expression|type)/, 'Java cannot start an expression here. Often a } is missing before this line, or a method is written inside another method.'],
  [/<identifier> expected/, 'Java expected a name here. Usually a statement is written directly in the class body, outside any method.'],
];

/** @type {[RegExp, string][]} */
const RUNTIME = [
  [/NullPointerException(?::.*because "?([^"]+)"? is null)?/, 'Something was null (no object) when it was used: a method call, a field or an array access. Find which reference on that line is null and why it was never set.'],
  [/ArrayIndexOutOfBoundsException: Index (-?\d+) out of bounds for length (\d+)/, 'Position $1 of an array with $2 elements was used; valid positions are 0 to one less than $2. Check the loop bounds (i < length, not i <= length).'],
  [/StringIndexOutOfBoundsException/, 'A position outside the String was used (charAt or substring). Valid positions are 0 to length() - 1.'],
  [/IndexOutOfBoundsException: Index (-?\d+) out of bounds for length (\d+)/, 'Position $1 of a list with $2 elements was used; valid positions are 0 to one less than $2.'],
  [/ArithmeticException: \/ by zero/, 'An integer was divided by zero. Check the divisor before dividing.'],
  [/NumberFormatException: For input string: "(.*?)"/, 'The text "$1" is not a number the parse method can read (spaces, letters or an empty string). Trim it or check the input first.'],
  [/InputMismatchException/, 'Scanner expected a number (nextInt, nextDouble…) but the next input was something else. Check the order and format of the program\'s input.'],
  [/NoSuchElementException/, 'There was nothing left to read: the program asks for more values than its input has, or next() was called on an empty iterator. Check the input box and the loop count.'],
  [/ClassCastException: class (\S+) cannot be cast to class (\S+)/, 'An object of type $1 was cast to $2, which it is not. Check the real type first (instanceof) or fix where the object comes from.'],
  [/StackOverflowError/, 'A method called itself (directly or through others) too many times. Usually the recursion never reaches its base case.'],
  [/ConcurrentModificationException/, 'A collection was changed (add or remove) while a for-each loop was going over it. Use the iterator\'s remove(), or collect the changes and apply them after the loop.'],
  [/UnsupportedOperationException/, 'This collection cannot be changed (List.of, Map.of, an unmodifiable view, or adding to Arrays.asList). Copy it into a new ArrayList or HashMap first.'],
  [/OutOfMemoryError/, 'The program used up its memory, often in an endless loop that keeps adding to a collection.'],
];

const fill = (text, m) => text.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? '');

/** Plain words for a compiler message, or null when it is not a common one. */
export function explainCompileError(message) {
  const first = String(message ?? '').split('\n')[0];
  for (const [re, text] of COMPILE) {
    const m = re.exec(first);
    if (m) return fill(text, m);
  }
  return null;
}

/** Plain words for a crash (stderr of a run), or null. Only the first exception line is read. */
export function explainRuntimeError(stderr) {
  const line = String(stderr ?? '').split('\n').find((l) => /(Exception|Error)\b/.test(l)) ?? '';
  for (const [re, text] of RUNTIME) {
    const m = re.exec(line);
    if (m) return fill(text, m);
  }
  return null;
}
