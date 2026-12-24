# PART 1: THE PYTHON ROADMAP

## Module 1: Meet Python

### 1. Why Python exists

`Python` is a language for giving a computer instructions, written so that people can read them. **Where you would use this:** renaming 200 files, adding up a spreadsheet, or running a website.

#### 1. Written to be read

> **Imagine:** A recipe says "add two eggs", not a page of kitchen engineering. Anyone who can read can follow it.

```diagram
{"n":"A:Your idea:0:0|B:Python words:0:1|C:!Computer does it:0:2","e":"A>B:you write|B>C:Python runs it"}
```

A file of Python instructions is called `code`. It uses ordinary words such as `print`, so you can often guess what a line does.

```python
price = 40
quantity = 3
print(price * quantity)  # 120
```

The last line shows 120 because `*` means multiply. **Try changing** 3 to 10 and predict the output.

#### 2. Where it came from

> **Imagine:** A house that started as one room built over a holiday and has been extended by many hands since.

```diagram
{"n":"A:1989 started by Guido van Rossum:0:0|B:1991 first public release:1:0|C:2008 Python 3:1:1|D:!2026 Python 3.15:0:1","e":"A>B:|B>C:|C>D:"}
```

Guido van Rossum began it over Christmas 1989. `Python 3` fixed old design problems in 2008 by breaking some older programs, which is why you may still hear about Python 2. This course uses Python 3 only.

| You want to | Python is |
| --- | --- |
| automate office chores | a very good fit |
| explore data and draw charts | a very good fit |
| build a web service | a good fit |
| write a phone game with heavy graphics | usually not the first choice |

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| learning from a Python 2 page (`print "hi"`) | use Python 3, where it is `print("hi")` |
| thinking the name is about the snake | it comes from the comedy group Monty Python |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| Python 3 (the version taught here) | 3.0 (2008) |
| newest release used as the baseline | 3.15 (October 2026) |

### 2. What a program is

A `program` is a list of instructions that a computer follows in order. **Where you would use this:** any job you would otherwise repeat by hand, such as working out a bill.

#### 1. Instructions in order

> **Imagine:** A to-do list followed by someone who never skips a line, never reorders and never guesses what you meant.

```diagram
{"n":"A:Line 1:0:0|B:Line 2:0:1|C:!Line 3:0:2","e":"A>B:then|B>C:then"}
```

Python starts at the top and runs one `line` at a time. Changing the order changes the result.

```python
print("Wake up")     # Wake up
print("Make tea")    # Make tea
print("Start work")  # Start work
```

The three messages appear in the same order as the lines. **Try changing** the order and predict what you will see.

#### 2. Input, steps, output

> **Imagine:** A juice stall: fruit goes in, it is squeezed, a glass comes out.

```diagram
{"n":"I:Input:0:0|P:Steps:0:1|O:!Output:0:2","e":"I>P:goes into|P>O:produces"}
```

Most programs take some `input`, do some steps with it, and give back `output`.

```python
cups = 4          # input
total = cups * 15  # step
print(total)      # 60
```

The screen shows 60 because the step used the value of `cups`. **Try changing** 4 to 7.

| Part | In a tea stall bill | In the code |
| --- | --- | --- |
| input | number of cups | `cups = 4` |
| steps | multiply by the price | `cups * 15` |
| output | the amount to pay | `print(total)` |

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using a value before giving it | put `cups = 4` above the line that uses `cups` |
| expecting a result without `print` | a script shows only what you ask it to show |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. Your first line

`print` is the instruction that puts something on the screen. **Where you would use this:** showing a total, a greeting or a "done" message.

#### 1. Saying something

> **Imagine:** You tell a parrot exactly what to say, and it repeats those words and nothing else.

```sequence
{"p":"Y:You|P:Python|S:Screen","m":"Y>P:print Hello|P>S:show Hello|S>Y:~you read Hello"}
```

Put the words inside `quotes` and the quotes inside `brackets`. The quotes mark where the text starts and ends, so they are not shown.

```python
print("Hello, Asha")  # Hello, Asha
```

Only the words between the quotes appear. **Try changing** the name to your own.

#### 2. Words or sums

> **Imagine:** Reading a sign aloud is different from answering the question written on it.

```diagram
{"n":"A:With quotes:0:0|B:!Shown as written:1:0|C:Without quotes:0:1|D:!Worked out first:1:1","e":"A>B:text|C>D:sum"}
```

Text in quotes is called a `string`. Without quotes, Python treats `2 + 3` as a sum and works it out.

```python
print("2 + 3")  # 2 + 3
print(2 + 3)    # 5
```

The first line is text and the second is arithmetic. **Try changing** `+` to `*` in both lines.

| You write | You see |
| --- | --- |
| `print("10 - 4")` | `10 - 4` |
| `print(10 - 4)` | `6` |
| `print("Total", 6)` | `Total 6` |

#### 3. Notes for people

> **Imagine:** A pencil note in the margin of a recipe. The cook reads it, the oven does not.

```diagram
{"n":"A:Line of code:0:0|B:!Python runs it:1:0|C:Text after #:0:1|D:!Python skips it:1:1","e":"A>B:run|C>D:ignore"}
```

A `comment` starts with `#`. The examples in this course use comments to show the output.

```python
# greet the first customer
print("Welcome")  # Welcome
```

The first line shows nothing because it is only a note. **Try changing** the second line into a comment.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `Print("hi")` | use a small `p`, because capitals matter |
| `print(Hello)` | add quotes, or Python looks for something named `Hello` |
| curly quotes pasted from a document | type straight quotes in the editor |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `print(...)` with brackets | 3.0 |

### 4. Errors are messages

An `error` is Python telling you what it could not understand and where. **Where you would use this:** every time you write code, because everyone gets errors.

#### 1. Read it from the bottom

> **Imagine:** A satnav saying "no such road". It is not angry, it is telling you which part to fix.

```diagram
{"n":"A:Run:0:0|B:Read last line:1:0|C:Find the line number:1:1|D:!Fix and run again:0:1","e":"A>B:error|B>C:then|C>D:then"}
```

The last line of the message names the kind of error and describes it. The lines above show the file and the line number.

```text
Traceback (most recent call last):
  File "shop.py", line 1, in <module>
    prnt("Hello")
    ^^^^
NameError: name 'prnt' is not defined. Did you mean: 'print'?
```

In plain English: on line 1 there is a word, `prnt`, that Python does not know. **Try changing** `print` to `pirnt` in any example and read the message aloud.

#### 2. Three errors you will meet first

> **Imagine:** A teacher's three usual remarks on homework: unfinished sentence, unknown word, and adding apples to a name.

```diagram
{"n":"S:!SyntaxError:0:0|A:Cannot read the line:1:0|N:!NameError:0:1|B:Unknown word:1:1|T:!TypeError:0:2|C:Wrong kinds mixed:1:2","e":"S>A:means|N>B:means|T>C:means"}
```

A `SyntaxError` is found before anything runs. A `NameError` or `TypeError` happens while running, when Python reaches that line.

| Broken line | Last line of the message | Fix |
| --- | --- | --- |
| `print("Hello)` | `SyntaxError: unterminated string literal (detected at line 1)` | close the quote |
| `print("Hello"` | `SyntaxError: '(' was never closed` | close the bracket |
| `prnt("Hello")` | `NameError: name 'prnt' is not defined. Did you mean: 'print'?` | spell `print` |
| `print("Age " + 30)` | `TypeError: can only concatenate str (not "int") to str` | use `print("Age", 30)` |

```python
print("Age", 30)  # Age 30
```

A comma lets `print` show text and a number side by side. **Try changing** the comma back to `+` and read the error.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| reading only the first line | start with the last line |
| changing many things at once | fix one thing, then run again |

#### Which Python version?

The exact wording of messages differs between versions; newer ones are usually more helpful.
