import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainCompileError, explainRuntimeError } from '../../src/prep/java-errors.js';

test('common javac messages get plain words, with the names from the message filled in', () => {
  assert.match(explainCompileError('method does not override or implement a method from a supertype'), /@Override says this method replaces one/);
  assert.match(explainCompileError('incompatible types: possible lossy conversion from double to int'), /A double value is going into int.*\(int\) value/);
  assert.match(explainCompileError('incompatible types: String cannot be converted to int'), /The value is String, but this place needs int/);
  assert.match(explainCompileError('Dog is not abstract and does not override abstract method speak() in Animal'), /Dog extends or implements Animal but has no speak\(\) yet/);
  assert.match(explainCompileError('non-static method helper() cannot be referenced from a static context'), /cannot use the method helper directly/);
  assert.match(explainCompileError('variable total might not have been initialized'), /^total can be read before/);
  assert.match(explainCompileError("';' expected"), /expected a ; to end/);
  assert.match(explainCompileError('unreported exception IOException; must be caught or declared to be thrown'), /IOException is a checked exception.*throws IOException/);
  assert.match(explainCompileError('cannot find symbol\n  symbol:   variable totl\n  location: class Main'), /does not know this name/);
});

test('a message that is not a common one, or nothing, gets no plain words', () => {
  assert.equal(explainCompileError('modifier sealed not allowed here'), null);
  assert.equal(explainCompileError(''), null);
  assert.equal(explainCompileError(undefined), null);
});

test('crashes: the first exception line is read, with index and length filled in', () => {
  const aioobe = 'Exception in thread "main" java.lang.ArrayIndexOutOfBoundsException: Index 5 out of bounds for length 5\n\tat Main.main(Main.java:7)';
  assert.match(explainRuntimeError(aioobe), /Position 5 of an array with 5 elements.*i < length/);
  assert.match(explainRuntimeError('Exception in thread "main" java.lang.ArithmeticException: / by zero'), /divided by zero/);
  assert.match(explainRuntimeError('Exception in thread "main" java.lang.NumberFormatException: For input string: "12a"'), /The text "12a" is not a number/);
  assert.match(explainRuntimeError('Exception in thread "main" java.lang.NullPointerException: Cannot invoke "String.length()" because "<local1>" is null'), /Something was null/);
  assert.match(explainRuntimeError('Exception in thread "main" java.util.NoSuchElementException\n\tat java.base/java.util.Scanner.throwFor'), /nothing left to read/);
  assert.equal(explainRuntimeError('hello\nworld'), null);
});
