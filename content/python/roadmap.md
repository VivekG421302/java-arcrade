# PART 1: THE PYTHON ROADMAP

## Module 1: Meet Python

### 1. Why Python exists

`Python` is a language for giving a computer instructions, written so that people can read them. **Where you would use this:** renaming 200 files, adding up a spreadsheet, or running a website.

Before reading on, guess what this prints.

```predict
print("2" + "2")
print(2 + 2)
```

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

Watch the values change one line at a time.

```visualise
price = 40
quantity = 3
total = price * quantity
print(total)
```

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

## Module 2: Values and names

### 1. Variables

A `variable` is a name stuck on a value so you can use it again. **Where you would use this:** remembering a price while you work out a bill.

Before reading on, guess what this prints.

```predict
a = 5
b = a
a = 8
print(a, b)
```

#### 1. A name for a value

> **Imagine:** A sticky label on a jar. You ask for the label and get what is inside.

```diagram
{"n":"A:price:0:0|B:!40:0:1","e":"A>B:names"}
```

Say the name, then `=`, then the value. Read `=` as "now names".

```python
price = 40
print(price)      # 40
print(price * 3)  # 120
```

Python looks up what `price` names each time. **Try changing** 40 to 55.

#### 2. Moving the label

> **Imagine:** You peel a label off one jar and stick it on another. The label now means the new jar.

```diagram
{"n":"A:score = 1:0:0|B:score = score + 1:0:1|C:!score names 2:0:2","e":"A>B:then|B>C:gives"}
```

The right side is worked out first, then the name is moved to the result.

```python
score = 1
score = score + 1
print(score)  # 2
```

The old value is used once, to make the new one. **Try changing** `+ 1` to `* 10`.

| Good name | Poor name | Why |
| --- | --- | --- |
| `total_price` | `t` | says what it holds |
| `age` | `2age` | a name cannot start with a digit |
| `first_name` | `first name` | a name cannot contain a space |

Watch the values change one line at a time.

```visualise
score = 1
best = score
score = score + 1
print(score, best)
```

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `40 = price` | the name goes on the left |
| `Price` and `price` mixed up | capitals make them different names |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Numbers and money

Python has whole numbers, called `int`, and numbers with a decimal point, called `float`. **Where you would use this:** splitting a restaurant bill.

#### 1. Two kinds of number

> **Imagine:** You count people in whole numbers, but you measure milk in part litres.

```diagram
{"n":"N:!Number:0:0|I:int, whole:0:1|F:float, with a point:1:1","e":"N>I:kind|N>F:kind"}
```

`type` tells you which kind a value is.

```python
print(type(7))    # <class 'int'>
print(type(7.5))  # <class 'float'>
```

The decimal point is what makes a `float`. **Try changing** 7 to 7.0.

#### 2. Dividing and sharing

> **Imagine:** Ten sweets for four children. You can cut sweets, or give whole ones and count what is left.

```diagram
{"n":"A:10 shared by 4:0:0|B:/ gives 2.5:0:1|C:!// gives 2 and % gives 2:0:2","e":"A>B:exact|B>C:whole"}
```

`/` divides exactly, `//` gives the whole part, and `%` gives what is left over.

```python
print(10 / 4)   # 2.5
print(10 // 4)  # 2
print(10 % 4)   # 2
```

Each sweet-sharing question has its own sign. **Try changing** 10 to 11.

#### 3. Small rounding surprises

> **Imagine:** A ruler marked only in halves and quarters cannot show one tenth exactly.

```diagram
{"n":"A:You type 0.1 + 0.2:0:0|B:Stored in binary:0:1|C:!A tiny error appears:0:2","e":"A>B:|B>C:"}
```

A `float` is very close but not always exact. `round` tidies it for showing.

```python
print(0.1 + 0.2)            # 0.30000000000000004
print(round(0.1 + 0.2, 2))  # 0.3
```

For money, you can also count in paise as whole numbers. **Try changing** the 2 in `round` to 1.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| expecting `10 / 2` to show `5` | `/` always gives a float, so it shows `5.0` |
| writing `1,000` | write `1000` or `1_000` |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `/` gives a float for whole numbers | 3.0 |
| `1_000` in code | 3.6 |

### 3. Text

Text is a `string`: characters in a fixed order. **Where you would use this:** tidying names typed into a form.

#### 1. Positions start at zero

> **Imagine:** Beads on a string, numbered from the knot. The first bead is zero steps away.

```diagram
{"n":"A:0 is A:0:0|B:1 is s:0:1|C:2 is h:0:2|D:3 is a:0:3","e":"A>B:|B>C:|C>D:"}
```

Square brackets pick a character by its position. `-1` means the last one.

```python
name = "Asha"
print(name[0])    # A
print(name[-1])   # a
print(len(name))  # 4
```

`len` counts 4 characters, so the last position is 3. **Try changing** `name` to your own.

#### 2. Making new text

> **Imagine:** You cannot repaint one bead, but you can thread a new string.

```diagram
{"n":"A:asha:0:0|B:!ASHA:0:1","e":"A>B:upper makes a copy"}
```

Methods such as `upper` give back new text. `+` joins pieces.

```python
name = "asha"
print(name.upper())    # ASHA
print(name)            # asha
print("Ms " + name)    # Ms asha
```

The original is unchanged. **Try changing** `upper` to `title`.

| Method | Turns `" ravi "` into |
| --- | --- |
| `.strip()` | `"ravi"` |
| `.upper()` | `" RAVI "` |
| `.title()` | `" Ravi "` |

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `name[4]` for a 4 letter name | the last position is 3 |
| `name.upper` without brackets | add `()` to run it |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. f-strings

An `f-string` is text with blanks that Python fills in. **Where you would use this:** printing a receipt or a greeting.

#### 1. Filling the blanks

> **Imagine:** A printed letter with a gap after "Dear", filled in for each person.

```diagram
{"n":"A:Text with blanks:0:0|B:Values:0:1|C:!Finished line:0:2","e":"A>B:takes|B>C:makes"}
```

Put `f` before the quote and the name inside `{ }`.

```python
item = "Tea"
cups = 3
print(f"{item} x {cups} = {cups * 15}")  # Tea x 3 = 45
```

Whatever is inside the braces is worked out first. **Try changing** `cups` to 5.

#### 2. Two decimal places

> **Imagine:** A shop writes 5.50, never 5.5.

```diagram
{"n":"A:5.5:0:0|B:!5.50:0:1","e":"A>B:shown with .2f"}
```

Add `:.2f` after the value to show two decimals.

```python
price = 5.5
print(f"Rs {price:.2f}")  # Rs 5.50
```

The value stays 5.5; only its look changes. **Try changing** `.2f` to `.1f`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| forgetting the `f` | the braces are shown as typed |
| the same quote inside and outside | use `'` inside `"` |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| f-strings | 3.6 |

### 5. True, False, None

`True` and `False` answer yes or no questions, and `None` means there is no value. **Where you would use this:** checking whether someone may apply for a licence.

#### 1. Yes or no

> **Imagine:** A light switch is on or off.

```diagram
{"n":"A:Is age at least 18?:0:0|B:!True or False:0:1","e":"A>B:answer"}
```

A comparison gives a `bool`. `and` needs both sides true; `or` needs one.

```python
age = 20
has_id = False
print(age >= 18)             # True
print(age >= 18 and has_id)  # False
```

The second line fails because one side is false. **Try changing** `has_id` to `True`.

| `a` | `b` | `a and b` | `a or b` |
| --- | --- | --- | --- |
| True | True | True | True |
| True | False | False | True |
| False | False | False | False |

#### 2. Nothing yet

> **Imagine:** An empty chair is not a person called zero.

```diagram
{"n":"A:winner:0:0|B:!None:0:1","e":"A>B:names"}
```

`None` marks a value you do not have yet. Test it with `is None`.

```python
winner = None
print(winner is None)  # True
print(0 is None)       # False
```

Zero is a number, so it is not `None`. **Try changing** `None` to `"Asha"`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `=` to compare | use `==` |
| writing `true` | use `True` |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Asking the user

`input` shows a question and waits for a typed answer. **Where you would use this:** any small tool that needs a name or a number.

#### 1. Ask and keep

> **Imagine:** A form at a counter: the clerk asks, you answer, they write it down.

```sequence
{"p":"P:Program|Y:You","m":"P>Y:Your name?|Y>P:~Asha|P>Y:Hello, Asha"}
```

In this app the question appears in a box. The line `# you type` shows the answer used in the example.

```python
# you type: Asha
name = input("Your name? ")  # Your name? Asha
print(f"Hello, {name}")      # Hello, Asha
```

The answer is kept in `name`. **Try changing** the question.

#### 2. Answers are text

> **Imagine:** A number written on a form is still ink until someone reads it as a number.

```diagram
{"n":"A:Typed 5:0:0|B:Text 5:0:1|C:!Number 5:0:2","e":"A>B:input gives|B>C:int turns"}
```

`input` always gives text. `int` turns it into a whole number.

```python
# you type: 5
cups = int(input("How many cups? "))  # How many cups? 5
print(cups * 15)                      # 75
```

Without `int`, `* 15` would repeat the text 15 times. **Try changing** the price.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| adding a number to an answer | wrap it in `int(...)` first |
| typing `five` for `int` | it raises `ValueError`, so type digits |

#### Which Python version?

Everything here works in every Python 3 version.

## Module 3: Decisions and repeating

### 1. if, elif, else

An `if` statement runs some lines only when a condition is true. **Where you would use this:** deciding a ticket price by age.

Before reading on, guess what this prints.

```predict
for n in range(3):
    print(n * 2)
```

#### 1. One choice

> **Imagine:** A road sign says turn left only if you are heading to the station.

```diagram
{"n":"A:Is it raining?:0:0|B:!Take umbrella:0:1|C:Carry on:0:2","e":"A>B:yes|A>C:either way"}
```

End the line with `:` and move the lines that depend on it four spaces right. That is called `indentation`.

```python
rain = True
if rain:
    print("Take an umbrella")  # Take an umbrella
print("Go out")                # Go out
```

The last line is not indented, so it always runs. **Try changing** `True` to `False`.

#### 2. Several choices

> **Imagine:** At a junction you take the first sign that matches your destination, and only one road.

```diagram
{"n":"A:age under 5:0:0|B:else under 60:0:1|C:!else:0:2","e":"A>B:no|B>C:no"}
```

`elif` means "otherwise, if". `else` catches the rest.

```python
age = 30
if age < 5:
    print("Free")
elif age < 60:
    print("Full fare")  # Full fare
else:
    print("Senior fare")
```

Only the first true branch runs. **Try changing** `age` to 70.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| missing `:` | add it at the end of the `if` line |
| mixed indentation | use four spaces each time |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. and, or, not

These words join or flip conditions. **Where you would use this:** a login that needs both a name and a password.

#### 1. Two keys

> **Imagine:** A bank locker opens only with your key and the bank's key.

```diagram
{"n":"A:name correct:0:0|B:password correct:0:1|C:!open:0:2","e":"A>C:and|B>C:and"}
```

`and` needs both sides true. `or` needs at least one.

```python
name_ok = True
pin_ok = False
print(name_ok and pin_ok)  # False
print(name_ok or pin_ok)   # True
```

One wrong key stops `and` but not `or`. **Try changing** `pin_ok`.

#### 2. The opposite

> **Imagine:** A sign that says closed is simply not open.

```diagram
{"n":"A:is_open False:0:0|B:!not is_open is True:0:1","e":"A>B:not"}
```

`not` flips `True` and `False`.

```python
is_open = False
if not is_open:
    print("Closed")  # Closed
```

The condition becomes true because the value was false. **Try changing** `is_open`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `x == 1 or 2` | write `x == 1 or x == 2` |
| using `&&` | Python uses the word `and` |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. for loops

A `for` loop does the same steps once for each item. **Where you would use this:** adding up every price in a basket.

#### 1. Once for each

> **Imagine:** Stamping every letter in a pile, one after another, until the pile is gone.

```diagram
{"n":"A:Take next item:0:0|B:!Do the steps:0:1|C:Finished:0:2","e":"A>B:item|B>A:more|A>C:none left"}
```

The name after `for` takes each value in turn.

```python
for fruit in ["apple", "mango"]:
    print(fruit)
# apple
# mango
```

The indented line ran twice. **Try changing** the list by adding a fruit.

#### 2. Counting and totals

> **Imagine:** A shopkeeper keeps a running total while scanning items.

```diagram
{"n":"A:total = 0:0:0|B:add each price:0:1|C:!print total:0:2","e":"A>B:start|B>C:after the loop"}
```

`range(3)` gives 0, 1, 2. To total, start at zero before the loop.

```python
total = 0
for price in [20, 35, 15]:
    total = total + price
print(total)  # 70
```

`print` is outside the loop, so it shows once. **Try changing** a price.

Watch the values change one line at a time.

```visualise
total = 0
for price in [20, 35, 15]:
    total = total + price
print(total)
```

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `total = 0` inside the loop | put it above the loop |
| expecting `range(3)` to include 3 | it stops before 3 |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. while loops

A `while` loop repeats as long as a condition stays true. **Where you would use this:** asking again until the password is right.

#### 1. Until it is done

> **Imagine:** You stir a sauce while it is still thin, and stop when it thickens.

```diagram
{"n":"A:Condition true?:0:0|B:Do the steps:0:1|C:!Stop:0:2","e":"A>B:yes|B>A:check again|A>C:no"}
```

Something inside the loop must move towards making the condition false.

```python
left = 3
while left > 0:
    print(left)
    left = left - 1
# 3
# 2
# 1
```

`left` shrinks until the test fails. **Try changing** 3 to 5.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| nothing changes inside the loop | it never ends; update the value |
| using `while` to walk a list | `for` is simpler |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. break and continue

`break` leaves a loop and `continue` skips to the next item. **Where you would use this:** stopping a search when you find it.

#### 1. Skip or stop

> **Imagine:** Sorting apples: you skip a bad one, and you stop when the bag is full.

```diagram
{"n":"A:Next apple:0:0|B:Bad? continue:0:1|C:!Bag full? break:0:2","e":"A>B:check|B>C:good"}
```

Use them inside an `if` in the loop.

```python
for n in [1, 2, 3, 4]:
    if n == 2:
        continue
    if n == 4:
        break
    print(n)
# 1
# 3
```

2 was skipped and 4 ended the loop. **Try changing** which number breaks.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using them outside a loop | they only work inside `for` or `while` |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. match

`match` compares one value against several cases. **Where you would use this:** handling a menu command.

#### 1. Sorting by label

> **Imagine:** A post room drops each letter into the tray for its label, with one tray for the unknown.

```diagram
{"n":"A:command:0:0|B:case add:0:1|C:case quit:1:1|D:!case _ anything else:0:3","e":"A>B:|A>C:|B>D:otherwise"}
```

The first matching `case` runs. `_` means anything else.

```python
command = "add"
match command:
    case "add":
        print("Adding")  # Adding
    case "quit":
        print("Bye")
    case _:
        print("Unknown")
```

Only one case runs. **Try changing** `command` to `"hello"`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| forgetting `case _` | unknown values then do nothing |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `match` | 3.10 |

## Module 4: Collections

### 1. Lists

A `list` holds several values in order, and you can change it. **Where you would use this:** a queue of customers.

Before reading on, guess what this prints.

```predict
first = [1, 2]
second = first
second.append(3)
print(first)
```

#### 1. An editable list

> **Imagine:** A shopping list on paper: you add to the bottom and cross things off.

```diagram
{"n":"A:0 milk:0:0|B:1 bread:0:1|C:!2 eggs added:0:2","e":"A>B:|B>C:append"}
```

Square brackets make a list. Positions start at 0.

```python
items = ["milk", "bread"]
items.append("eggs")
print(items)     # ['milk', 'bread', 'eggs']
print(items[0])  # milk
```

`append` changes the same list. **Try changing** `0` to `2`.

#### 2. Taking out

> **Imagine:** The person at the front of the queue is served and leaves.

```diagram
{"n":"A:Asha, Ravi:0:0|B:!Ravi:0:1","e":"A>B:pop(0)"}
```

`pop(0)` removes the first item and gives it to you.

```python
queue = ["Asha", "Ravi"]
served = queue.pop(0)
print(served)  # Asha
print(queue)   # ['Ravi']
```

The list is now shorter. **Try changing** `pop(0)` to `pop()`.

Watch the values change one line at a time.

```visualise
queue = ["Asha", "Ravi"]
same = queue
copy = list(queue)
same.append("Meena")
print(queue)
print(copy)
```

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `items = items.append(x)` | `append` returns `None`; just call it |
| position past the end | check `len` first |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Tuples

A `tuple` is a fixed group of values. **Where you would use this:** keeping a seat row and number together.

#### 1. Printed and fixed

> **Imagine:** A printed train ticket: you can read it, not rewrite it.

```diagram
{"n":"A:coach B2:0:0|B:!seat 14:0:1","e":"A>B:kept together"}
```

Round brackets make a tuple. You can unpack it into names.

```python
ticket = ("B2", 14)
coach, seat = ticket
print(coach)  # B2
print(seat)   # 14
```

Each name takes one part, in order. **Try changing** the seat number.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `ticket[1] = 15` | a tuple cannot change; make a new one |
| `(5)` as a one item tuple | write `(5,)` |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. Dictionaries

A `dict` finds a value by its key. **Where you would use this:** looking up a price by item name.

#### 1. Look it up by name

> **Imagine:** A phone book: you search a name and read the number.

```diagram
{"n":"A:tea:0:0|B:!15:1:0|C:coffee:0:1|D:!25:1:1","e":"A>B:|C>D:"}
```

Curly brackets hold `key: value` pairs.

```python
prices = {"tea": 15, "coffee": 25}
print(prices["tea"])          # 15
print(prices.get("milk", 0))  # 0
```

`get` gives a fallback instead of an error. **Try changing** `"milk"` to `"coffee"`.

#### 2. Adding and walking

> **Imagine:** You write a new entry, then read the book page by page.

```diagram
{"n":"A:Add a key:0:0|B:!Loop over items:0:1","e":"A>B:then"}
```

Assign to a new key to add it. `items()` gives each pair.

```python
stock = {"pen": 4}
stock["book"] = 2
for name, count in stock.items():
    print(name, count)
# pen 4
# book 2
```

Pairs come out in the order added. **Try changing** a count.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `prices["milk"]` when missing | it raises `KeyError`; use `get` |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| dictionaries keep insertion order | 3.7 |

### 4. Sets

A `set` keeps each value once. **Where you would use this:** finding who signed up twice.

#### 1. No repeats

> **Imagine:** A guest list: writing a name twice still means one guest.

```diagram
{"n":"A:asha, ravi, asha:0:0|B:!asha, ravi:0:1","e":"A>B:set"}
```

`set` removes repeats. It has no positions, so use `sorted` to show it in order.

```python
names = ["asha", "ravi", "asha"]
unique = set(names)
print(len(unique))     # 2
print(sorted(unique))  # ['asha', 'ravi']
```

The second `asha` was dropped. **Try changing** it to `meena`.

#### 2. In both

> **Imagine:** Two friend groups: who is in both?

```diagram
{"n":"A:monday group:0:0|B:friday group:1:0|C:!in both:0:1","e":"A>C:&|B>C:&"}
```

`&` gives the values found in both sets.

```python
monday = {"asha", "ravi"}
friday = {"ravi", "meena"}
print(monday & friday)  # {'ravi'}
```

Only Ravi is in both. **Try changing** `&` to `-` to see Monday only.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `{}` for an empty set | that is a dictionary; use `set()` |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. Slicing

A slice copies part of a list or text. **Where you would use this:** showing the last three orders.

#### 1. Cut a piece

> **Imagine:** Cutting a loaf: you choose where to start and stop cutting.

```diagram
{"n":"A:10 20 30 40 50:0:0|B:!20 30:0:1","e":"A>B:from 1 up to 3"}
```

`[start:stop]` includes start and leaves out stop. A negative start counts from the end.

```python
orders = [10, 20, 30, 40, 50]
print(orders[1:3])  # [20, 30]
print(orders[-3:])  # [30, 40, 50]
```

Position 3 is not included in the first one. **Try changing** `-3` to `-1`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| expecting `[1:3]` to give three items | it gives two |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Comprehensions

A comprehension builds a new list from another in one line. **Where you would use this:** picking the passing marks.

#### 1. Filter and change

> **Imagine:** A sieve keeps what you want, and a stamp marks each piece, in one move.

```diagram
{"n":"A:all marks:0:0|B:keep 40 and up:0:1|C:!new list:0:2","e":"A>B:if|B>C:collect"}
```

Read it as: this value, for each item, if it passes.

```python
marks = [35, 60, 80]
passed = [m for m in marks if m >= 40]
print(passed)                   # [60, 80]
print([m + 5 for m in marks])   # [40, 65, 85]
```

The original list is untouched. **Try changing** 40 to 70.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| very long comprehensions | use a normal loop when it is hard to read |

#### Which Python version?

Everything here works in every Python 3 version.

### 7. Which one to use

Choose a collection by what you need to do with it. **Where you would use this:** designing a small shop program.

#### 1. The right container

> **Imagine:** A kitchen has jars, trays and labelled tins, each good for one thing.

```diagram
{"n":"A:Need to look up by name?:0:0|B:dict:1:0|C:Need no repeats?:0:1|D:set:1:1|E:!list, or tuple if fixed:0:2","e":"A>B:yes|A>C:no|C>D:yes|C>E:no"}
```

Ask the questions in the diagram from the top.

```python
menu = {"tea": 15}       # look up a price
visitors = {"asha"}      # no repeats
queue = ["ravi"]         # order matters
point = (19, 72)         # fixed pair
print(len(menu), len(visitors), len(queue), len(point))  # 1 1 1 2
```

Each line picks the container that fits its job.

| Need | Use |
| --- | --- |
| order, will change | list |
| fixed group | tuple |
| find by name | dict |
| no repeats | set |

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| searching a long list by name | a dictionary is simpler and faster |

#### Which Python version?

Everything here works in every Python 3 version.

## Module 5: Functions and modules

### 1. Functions

A `function` is a named set of steps you can run again and again. **Where you would use this:** working out tax on many bills.

Before reading on, guess what this prints.

```predict
def add(a, b=10):
    return a + b

print(add(1))
print(add(1, 2))
```

#### 1. Press a button

> **Imagine:** A coffee machine button: one press runs every step for you.

```diagram
{"n":"A:input:0:0|B:function:0:1|C:!result:0:2","e":"A>B:goes in|B>C:return"}
```

`def` creates it. The value after `return` comes back to the caller.

```python
def double(number):
    return number * 2

print(double(4))   # 8
print(double(10))  # 20
```

The steps are written once and used twice. **Try changing** `* 2` to `* 3`.

#### 2. Return or print

> **Imagine:** A waiter can hand you the dish, or only shout its name.

```diagram
{"n":"A:return hands a value back:0:0|B:!print only shows it:0:1","e":"A>B:not the same"}
```

Without `return`, a function gives back `None`.

```python
def shout():
    print("Tea")

result = shout()
print(result)
# Tea
# None
```

`shout` showed text but handed nothing back. **Try changing** `print` to `return`.

Watch the values change one line at a time.

```visualise
def double(n):
    result = n * 2
    return result

x = double(4)
print(x)
```

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| calling `double` without brackets | write `double(4)` |
| code after `return` | it never runs |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Arguments and defaults

An `argument` is a value you hand to a function, and a `default` is used when you hand none. **Where you would use this:** greeting people in different ways.

#### 1. The usual

> **Imagine:** At a sandwich counter, "the usual" bread is used unless you say otherwise.

```diagram
{"n":"A:greet(Asha):0:0|B:word is Hello:0:1|C:!Hello Asha:0:2","e":"A>B:none given|B>C:"}
```

Put `=` after a name in `def` to give it a default. You can name an argument when calling.

```python
def greet(name, word="Hello"):
    print(f"{word}, {name}")

greet("Asha")
greet("Ravi", word="Hi")
# Hello, Asha
# Hi, Ravi
```

The second call replaced the default. **Try changing** the default word.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| a default before a plain name | put defaults last |
| `[]` as a default | the list is shared between calls; use `None` |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. Scope

`Scope` is where a name can be seen. **Where you would use this:** understanding why a name is not found.

#### 1. Stays in the room

> **Imagine:** What is said inside a closed room is not heard outside.

```diagram
{"n":"A:outside names:0:0|B:!inside the function:0:1","e":"A>B:can be read inside"}
```

A name made inside a function lives only there. Return it to use it outside.

```python
def make():
    secret = 42
    return secret

value = make()
print(value)  # 42
```

`secret` is gone after the call, but its value was returned. **Try changing** the last line to print `secret` and read the `NameError`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using an inner name outside | return it |
| changing an outer number inside | pass it in and return the new one |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. Imports

`import` brings in code that someone already wrote. **Where you would use this:** finding the number of days between two dates.

#### 1. Borrow a tool

> **Imagine:** You borrow a drill from a neighbour instead of building one.

```diagram
{"n":"A:your file:0:0|B:!datetime module:0:1","e":"A>B:import"}
```

A file of ready code is a `module`. Python comes with many.

```python
from datetime import date
import math

gap = date(2026, 1, 10) - date(2026, 1, 1)
print(gap.days)       # 9
print(math.sqrt(16))  # 4.0
```

`from` picks one thing; `import math` brings the whole module. **Try changing** a date.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| naming your file `math.py` | it hides the real module; rename it |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. Packages, venv, pip

A `package` is code you install, `pip` installs it and a `venv` keeps each project's packages apart. **Where you would use this:** setting up a project on your own computer.

#### 1. A toolbox per job

> **Imagine:** A plumber and a painter keep separate toolboxes so nothing gets mixed up.

```diagram
{"n":"A:project one with its venv:0:0|B:project two with its venv:1:0|C:!one Python:0:1","e":"C>A:|C>B:"}
```

These commands are typed in your computer's terminal, not in this app.

```text
python -m venv .venv
source .venv/bin/activate      (Windows: .venv\Scripts\activate)
pip install requests
pip freeze > requirements.txt
```

The last command writes down what is installed, so someone else can install the same.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| installing without activating | activate the venv first |
| sharing the `.venv` folder | share `requirements.txt` |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `venv` built in | 3.3 |

### 6. Lambdas and sorting

A `lambda` is a tiny function written in one line, often used to say how to sort. **Where you would use this:** listing products from cheapest to dearest.

#### 1. A note on the pile

> **Imagine:** A note on a pile of files says: sort these by date.

```diagram
{"n":"A:items:0:0|B:key picks the value:0:1|C:!sorted list:0:2","e":"A>B:each|B>C:order"}
```

`sorted` returns a new list. `key` tells it what to compare.

```python
items = [("tea", 15), ("juice", 40), ("water", 10)]
by_price = sorted(items, key=lambda item: item[1])
print(by_price[0])   # ('water', 10)
print(by_price[-1])  # ('juice', 40)
```

The lambda takes one item and gives its price. **Try changing** `item[1]` to `item[0]`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| expecting `sorted` to change the list | it makes a new one; `.sort()` changes it |

#### Which Python version?

Everything here works in every Python 3 version.

## Module 6: Files, errors and tidy code

### 1. Reading and writing files

A `file` keeps information after the program ends. **Where you would use this:** saving a list of expenses. In this app files live in the browser's memory and vanish on reload.

Before reading on, guess what this prints.

```predict
try:
    print(int("3") + 1)
    print(int("x"))
except ValueError:
    print("oops")
```

#### 1. Open, use, close

> **Imagine:** You open a notebook, write in it and close it.

```sequence
{"p":"P:Program|F:File","m":"P>F:open|P>F:write|P>F:close|F>P:~saved"}
```

`with open(...)` opens the file and closes it for you. `"w"` writes over, `"a"` adds to the end.

```python
with open("notes.txt", "w") as f:
    f.write("tea\nmilk\n")

with open("notes.txt") as f:
    for line in f:
        print(line.strip())
# tea
# milk
```

`strip` removes the line break. **Try changing** the words.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using `"w"` to add a line | it erases the file; use `"a"` |
| forgetting `\n` | the words run together |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Paths

A `path` is the address of a file or folder. **Where you would use this:** finding every report in a folder.

#### 1. A postal address

> **Imagine:** An address narrows from city to street to house.

```diagram
{"n":"A:reports:0:0|B:2026:0:1|C:!may.txt:0:2","e":"A>B:|B>C:"}
```

`Path` from `pathlib` builds addresses with `/` and can search a folder.

```python
from pathlib import Path

folder = Path("reports")
folder.mkdir(exist_ok=True)
(folder / "may.txt").write_text("ok")
print((folder / "may.txt").exists())  # True
print((folder / "may.txt").suffix)    # .txt
```

`/` joins the parts correctly on any computer. **Try changing** the file name.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| joining paths with `+` | use `/` |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `pathlib` | 3.4 |

### 3. CSV and JSON

`CSV` is a plain table and `JSON` holds nested data. **Where you would use this:** moving data between a spreadsheet and a program.

#### 1. Rows of a table

> **Imagine:** A table on paper: one row per thing, commas between the columns.

```diagram
{"n":"A:CSV text:0:0|B:!a dictionary per row:0:1","e":"A>B:DictReader"}
```

The `csv` module reads rows. Every value arrives as text.

```python
import csv

rows = ["item,cost", "tea,15", "bus,30"]
total = 0
for row in csv.DictReader(rows):
    total += int(row["cost"])
print(total)  # 45
```

`int` turns the text into numbers before adding. **Try changing** a cost.

#### 2. A nested form

> **Imagine:** A form with a box that has smaller boxes inside it.

```diagram
{"n":"A:dictionary:0:0|B:!JSON text:0:1|C:dictionary again:0:2","e":"A>B:dumps|B>C:loads"}
```

`json.dumps` makes text and `json.loads` reads it back.

```python
import json

order = {"name": "Asha", "items": ["tea"]}
text = json.dumps(order)
print(text)                          # {"name": "Asha", "items": ["tea"]}
print(json.loads(text)["items"][0])  # tea
```

The structure survives the round trip. **Try changing** the items.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| adding CSV values directly | convert with `int` or `float` |
| single quotes in JSON text | JSON needs double quotes |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. Exceptions

An `exception` is an error your program can catch and handle. **Where you would use this:** rejecting a typo without crashing.

#### 1. A safety net

> **Imagine:** A net under a trapeze: if someone falls, the show goes on.

```diagram
{"n":"A:try:0:0|B:works?:0:1|C:!except handles it:0:2","e":"A>B:run|B>C:no"}
```

Put risky lines under `try` and name the error you expect.

```python
for text in ["5", "five"]:
    try:
        print(int(text) * 2)
    except ValueError:
        print("Please type digits")
# 10
# Please type digits
```

The second value failed and the program carried on. **Try changing** the list.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| a bare `except:` | name the error, or you hide real bugs |
| too much inside `try` | keep only the risky line |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. with blocks

A `with` block tidies up for you when it ends. **Where you would use this:** making sure a file is closed even after an error.

#### 1. A self-closing door

> **Imagine:** A door with a spring closes itself, even if you rush out.

```sequence
{"p":"P:Program|F:File","m":"P>F:with opens|P>F:work fails|F>P:~closed anyway"}
```

The file closes when the block ends, however it ends.

```python
try:
    with open("log.txt", "w") as f:
        f.write("start")
        raise ValueError("boom")
except ValueError:
    print(f.closed)  # True
```

The error happened inside, yet the file was closed. **Try changing** the message.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using the file after the block | it is closed; do the work inside |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Logging and debugging

`Logging` records what a program did, so you can find where it went wrong. **Where you would use this:** finding why a report was wrong last night.

#### 1. A flight recorder

> **Imagine:** A recorder notes what happened so it can be checked later.

```diagram
{"n":"A:run the program:0:0|B:read the log:0:1|C:!find the first wrong value:0:2","e":"A>B:|B>C:"}
```

`logging` labels each message with its level. This setting shows them in the terminal.

```python
import logging, sys

logging.basicConfig(stream=sys.stdout, level=logging.INFO, format="%(levelname)s %(message)s", force=True)
for price in [10, -5]:
    logging.info("price=%s", price)
# INFO price=10
# INFO price=-5
```

The log shows the bad value going in. **Try changing** `INFO` to `WARNING`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| leaving many `print` lines behind | use logging, which can be switched off |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `force=True` | 3.8 |

## Module 7: Objects and types

Before reading on, guess what this prints.

```predict
class Dog:
    def __init__(self, name):
        self.name = name

a = Dog("Bruno")
b = a
b.name = "Tiger"
print(a.name)
```

### 1. Classes and objects

A `class` describes a kind of thing, and an `object` is one such thing. **Where you would use this:** keeping many bank accounts, each with its own balance.

#### 1. Cutter and cookies

> **Imagine:** One cookie cutter makes many cookies, and each can be iced differently.

```diagram
{"n":"A:class Account:0:0|B:!account of Asha:0:1|C:account of Ravi:1:1","e":"A>B:makes|A>C:makes"}
```

`__init__` runs when an object is made. `self.name` stores a value on that object.

```python
class Account:
    def __init__(self, owner, balance):
        self.owner = owner
        self.balance = balance

a = Account("Asha", 500)
b = Account("Ravi", 80)
print(a.owner, a.balance)  # Asha 500
print(b.owner, b.balance)  # Ravi 80
```

Each object keeps its own values. **Try changing** Ravi's balance.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| forgetting `self.` | the value is lost when `__init__` ends |
| `Account` when you mean an object | call it: `Account("Asha", 500)` |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Methods and self

A `method` is a function that belongs to an object, and `self` is that object. **Where you would use this:** depositing into one account only.

#### 1. Each knows its own

> **Imagine:** Every cookie knows its own icing, and not the others'.

```sequence
{"p":"Y:You|A:account","m":"Y>A:deposit 100|A>A:add to own balance|A>Y:~new balance"}
```

`a.deposit(100)` passes `a` in as `self`.

```python
class Account:
    def __init__(self):
        self.balance = 0

    def deposit(self, amount):
        self.balance += amount

a = Account()
a.deposit(100)
a.deposit(50)
print(a.balance)  # 150
```

Both calls changed the same object. **Try changing** an amount.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| leaving `self` out of the `def` | every method takes it first |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. Inheritance and composition

`Inheritance` makes a special kind of a class, and `composition` puts one object inside another. **Where you would use this:** drawing several shapes that share behaviour.

#### 1. A family trait

> **Imagine:** A child has the family nose and also a talent of their own.

```diagram
{"n":"A:Shape:0:0|B:!Square:0:1","e":"A>B:is a kind of"}
```

`Square(Shape)` gets everything `Shape` has and can replace parts.

```python
class Shape:
    def area(self):
        return 0

    def describe(self):
        print(f"area {self.area()}")

class Square(Shape):
    def __init__(self, side):
        self.side = side

    def area(self):
        return self.side ** 2

Square(3).describe()
# area 9
```

`describe` came from `Shape` but used the `area` of `Square`. **Try changing** the side.

#### 2. A fitted part

> **Imagine:** A car has an engine. It is not a kind of engine.

```diagram
{"n":"A:Car:0:0|B:!Engine:0:1","e":"A>B:has a"}
```

Store the other object as a value.

```python
class Engine:
    def start(self):
        return "vroom"

class Car:
    def __init__(self):
        self.engine = Engine()

print(Car().engine.start())  # vroom
```

The car asks its engine to do the work. **Try changing** the sound.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| inheriting just to reuse one method | prefer a part inside |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. Dataclasses

A `dataclass` writes the repetitive set-up of a data class for you. **Where you would use this:** holding the details of an order.

#### 1. A printed form

> **Imagine:** A form already has the boxes; you only fill them.

```diagram
{"n":"A:fields you list:0:0|B:!ready-made init, print and compare:0:1","e":"A>B:dataclass"}
```

List each field with its type.

```python
from dataclasses import dataclass

@dataclass
class Order:
    item: str
    qty: int = 1

o = Order("tea", 2)
print(o)                      # Order(item='tea', qty=2)
print(o == Order("tea", 2))   # True
```

Printing and comparing work with no extra code. **Try changing** `qty`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| a list as a default | use `field(default_factory=list)` |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `dataclass` | 3.7 |

### 5. Special methods

`Special methods`, named with double underscores, let your object work with `print`, `len` and more. **Where you would use this:** making a basket that can say how full it is.

#### 1. Teach it to answer

> **Imagine:** You teach a new helper to answer "how big?" the same way everyone else does.

```diagram
{"n":"A:len(basket):0:0|B:!basket.__len__():0:1","e":"A>B:calls"}
```

`__len__` answers `len` and `__str__` answers `print`.

```python
class Basket:
    def __init__(self):
        self.items = []

    def __len__(self):
        return len(self.items)

    def __str__(self):
        return ", ".join(self.items)

b = Basket()
b.items += ["tea", "bun"]
print(len(b))  # 2
print(b)       # tea, bun
```

Python called your methods for you. **Try changing** the items.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `__str__` that prints | it must return text |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Type hints

A `type hint` says what kind of value is expected. Python does not enforce it. **Where you would use this:** helping your editor catch mistakes early.

#### 1. Labels on jars

> **Imagine:** A jar labelled sugar can still hold salt; the label helps the cook notice.

```diagram
{"n":"A:hinted code:0:0|B:checker such as mypy:0:1|C:!warning before running:0:2","e":"A>B:reads|B>C:reports"}
```

Write `: type` after a parameter and `->` for the result.

```python
def total(prices: list[int]) -> int:
    return sum(prices)

print(total([10, 20]))  # 30
```

The hints document the function. **Try changing** a price to text and read the error from `sum`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| expecting hints to block wrong values | check the value yourself or run a checker |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `list[int]` | 3.9 |

## Module 8: Automating everyday work

Before reading on, guess what this prints.

```predict
files = ["a.jpg", "b.pdf", "c.jpg"]
print(len([f for f in files if f.endswith(".jpg")]))
```

### 1. Organising folders

A script can sort files faster than you can drag them. **Where you would use this:** tidying a Downloads folder.

#### 1. A filing clerk

> **Imagine:** A clerk reads each paper's heading and puts it in the matching tray.

```diagram
{"n":"A:one messy folder:0:0|B:read each ending:0:1|C:!a folder per type:0:2","e":"A>B:|B>C:move"}
```

`suffix` gives the ending and `rename` moves a file. This app's files are pretend ones in memory.

```python
from pathlib import Path

box = Path("inbox")
box.mkdir(exist_ok=True)
(box / "bill.pdf").write_text("x")
for f in list(box.iterdir()):
    if f.is_file():
        target = box / f.suffix[1:]
        target.mkdir(exist_ok=True)
        f.rename(target / f.name)
print((box / "pdf" / "bill.pdf").exists())  # True
```

The file now sits in a folder named after its ending. **Try changing** `.pdf` to `.jpg`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| moving without checking first | print the plan before you move |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Spreadsheets

Spreadsheet data saved as CSV can be read and combined by a script. **Where you would use this:** joining a price sheet to a sales sheet.

#### 1. A tireless assistant

> **Imagine:** An assistant looks up each sale in the price list, all day, without slipping.

```diagram
{"n":"A:prices sheet:0:0|B:sales sheet:1:0|C:!merged totals:0:1","e":"A>C:|B>C:"}
```

Turn one sheet into a dictionary, then walk the other.

```python
import csv

prices = ["item,price", "tea,15", "bun,20"]
sales = ["item,qty", "tea,3", "bun,2"]
cost = {r["item"]: int(r["price"]) for r in csv.DictReader(prices)}
for r in csv.DictReader(sales):
    print(r["item"], int(r["qty"]) * cost[r["item"]])
# tea 45
# bun 40
```

Each sale found its price by name. **Try changing** a quantity.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| item missing from the price list | use `get` and report it |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. Dates and schedules

The `datetime` module adds, subtracts and formats dates. **Where you would use this:** reminding someone before a bill is due.

#### 1. A wall calendar

> **Imagine:** You circle a date and count the days back to today.

```diagram
{"n":"A:today:0:0|B:add days with timedelta:0:1|C:!due date:0:2","e":"A>B:|B>C:"}
```

`timedelta` is a length of time. `strftime` formats a date.

```python
from datetime import date, timedelta

sent = date(2026, 3, 1)
due = sent + timedelta(days=15)
print(due)                     # 2026-03-16
print(due.strftime("%d %b"))   # 16 Mar
```

Python knows how long each month is. **Try changing** 15 to 45.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| comparing date text | convert with `date.fromisoformat` |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. Text patterns (regex)

A `regular expression` describes the shape of text to find. **Where you would use this:** pulling phone numbers out of messages.

#### 1. A shape detector

> **Imagine:** A metal detector beeps for metal, whatever the object is called.

```diagram
{"n":"A:message:0:0|B:pattern of 10 digits:0:1|C:!matches:0:2","e":"A>B:search|B>C:"}
```

`\d` means a digit and `{10}` means ten of them. `\b` marks an edge.

```python
import re

text = "Call 9876543210 or 9123456780 today"
print(re.findall(r"\b\d{10}\b", text))  # ['9876543210', '9123456780']
```

The `r` before the quote keeps backslashes as they are. **Try changing** 10 to 3.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| leaving out the `r` | write patterns as `r"..."` |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. Calling a web service

A `web service` answers a request with data, often as JSON. **Where you would use this:** showing today's exchange rate.

#### 1. Order from a menu

> **Imagine:** You ask for a dish by name and the kitchen sends it back.

```sequence
{"p":"P:Program|S:Service","m":"P>S:GET /rate|S>P:~200 and JSON|P>P:read the value"}
```

This app cannot reach other sites, so the reply is written in. On your computer `urllib.request` or `requests` fetches it.

```python
import json

status = 200
body = '{"base": "USD", "rates": {"INR": 90}}'
if status == 200:
    data = json.loads(body)
    print(data["rates"]["INR"])  # 90
```

Check the status before reading the body. The number is made up. **Try changing** `status` to 404.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| no timeout on a real request | always set one |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Command-line tools

A `command-line tool` takes options typed after its name. **Where you would use this:** making a script others can reuse.

#### 1. A vending machine

> **Imagine:** You choose the item and the quantity with buttons.

```diagram
{"n":"A:typed options:0:0|B:argparse:0:1|C:!values in your program:0:2","e":"A>B:|B>C:"}
```

`argparse` reads options. Here we pass a list in place of the terminal.

```python
import argparse

p = argparse.ArgumentParser()
p.add_argument("name")
p.add_argument("--times", type=int, default=1)
args = p.parse_args(["Asha", "--times", "2"])
for _ in range(args.times):
    print("Hi", args.name)
# Hi Asha
# Hi Asha
```

On your computer, `parse_args()` with no list reads what you typed. **Try changing** `2`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| forgetting `type=int` | options arrive as text |

#### Which Python version?

Everything here works in every Python 3 version.

## Module 9: Data and databases

Before reading on, guess what this prints.

```predict
sales = {"tea": 3, "bun": 5}
print(max(sales, key=sales.get))
```

### 1. SQLite

`SQLite` is a small database kept in a single file, built into Python. **Where you would use this:** keeping contacts that you can search.

#### 1. One drawer, many cards

> **Imagine:** A filing cabinet in one drawer: cards with the same boxes on each.

```diagram
{"n":"A:table contacts:0:0|B:rows, one per person:0:1|C:!query picks rows:0:2","e":"A>B:holds|B>C:"}
```

`SQL` is the language for asking. `:memory:` makes a database that vanishes afterwards.

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("create table contacts (name text, phone text)")
db.execute("insert into contacts values ('Asha', '98765')")
for row in db.execute("select name, phone from contacts"):
    print(row)  # ('Asha', '98765')
```

Each row comes back as a tuple. **Try changing** the number.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| data missing after closing | call `commit` before closing a file database |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Safe queries

A `parameterised query` sends values separately from the command. **Where you would use this:** searching by a name typed by a stranger.

#### 1. Answers, never orders

> **Imagine:** A form accepts what you write as an answer; writing an order in the box does nothing.

```sequence
{"p":"P:Program|D:Database","m":"P>D:query with ?|P>D:value sent apart|D>P:~matching rows"}
```

Put `?` in the query and pass the values in a tuple. Gluing text into SQL allows `SQL injection`.

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("create table contacts (name text, phone text)")
db.execute("insert into contacts values (?, ?)", ("Asha", "98765"))
bad = "x' or '1'='1"
rows = db.execute("select * from contacts where name = ?", (bad,)).fetchall()
print(rows)  # []
```

The trick text was treated as a name, so nothing matched. **Try changing** `bad` to `"Asha"`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| building SQL with an f-string | use `?` placeholders |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. pandas tables

`pandas` works on whole tables at once. **Where you would use this:** totalling thousands of sales by product.

#### 1. A spreadsheet you can instruct

> **Imagine:** Instead of dragging formulas, you tell the sheet what you want.

```diagram
{"n":"A:table:0:0|B:group by item:0:1|C:!sum each group:0:2","e":"A>B:|B>C:"}
```

Install it with `pip install pandas`.

*Runs on your computer, not in this app.*

```py
import pandas as pd

df = pd.DataFrame({"item": ["tea", "bun", "tea"], "amount": [15, 20, 30]})
print(df.groupby("item")["amount"].sum())
```

It shows 20 for bun and 45 for tea.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| expecting the app to run it | run pandas on your computer |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `pandas` | a package you install |

### 4. Cleaning data

`Cleaning` means fixing or removing messy values before using them. **Where you would use this:** preparing names typed in many styles.

#### 1. Wash before cooking

> **Imagine:** Vegetables are washed and the bad ones removed before they go in the pot.

```diagram
{"n":"A:raw rows:0:0|B:strip and fix case:0:1|C:drop the empty ones:0:2|D:!clean rows:0:3","e":"A>B:|B>C:|C>D:"}
```

Tidy each value, then skip what is unusable.

```python
raw = ["  asha ", "", "RAVI"]
clean = [n.strip().title() for n in raw if n.strip()]
print(clean)  # ['Asha', 'Ravi']
```

The empty entry was dropped. **Try changing** a name.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| cleaning the only copy | keep the raw data |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. Charts

A `chart` shows numbers as shapes you can compare at a glance. **Where you would use this:** showing spending by month.

#### 1. A picture, not a ledger

> **Imagine:** A bar picture shows the biggest month before you read a single number.

```diagram
{"n":"A:numbers:0:0|B:matplotlib:0:1|C:!chart image:0:2","e":"A>B:|B>C:"}
```

Install it with `pip install matplotlib`.

*Runs on your computer, not in this app.*

```py
import matplotlib.pyplot as plt

plt.bar(["Jan", "Feb"], [120, 90])
plt.title("Spending")
plt.savefig("spending.png")
```

It saves a picture with two bars.

#### 2. Bars from text

> **Imagine:** With only a typewriter you can still draw bars with symbols.

```diagram
{"n":"A:value 4:0:0|B:!####:0:1","e":"A>B:repeat"}
```

Multiplying text repeats it.

```python
for month, n in {"Jan": 4, "Feb": 2}.items():
    print(month, "#" * n)
# Jan ####
# Feb ##
```

Longer bar, bigger value. **Try changing** a number.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| bars that do not start at zero | start at zero so sizes are honest |

#### Which Python version?

Everything here works in every Python 3 version.

## Module 10: Build web APIs

Before reading on, guess what this prints.

```predict
codes = {200: "OK", 404: "Not found"}
print(codes.get(404))
print(codes.get(500, "Unknown"))
```

### 1. How the web talks

A program sends a `request` and a server sends back a `response` with a status code. **Where you would use this:** reading why a page failed to load.

#### 1. Letter and reply

> **Imagine:** You post a letter and get a reply that starts with whether it could be done.

```sequence
{"p":"B:Browser|S:Server","m":"B>S:GET /menu|S>B:~200 and the menu"}
```

`200` means fine, `404` not found, `422` bad input, `500` the server broke.

```python
def meaning(status):
    if status < 300:
        return "success"
    if status < 500:
        return "your request has a problem"
    return "the server failed"

print(meaning(200))  # success
print(meaning(404))  # your request has a problem
```

The first digit tells the family. **Try changing** to 500.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| returning 200 for a failure | send the code that fits |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. First API

An `API` is a set of addresses that other programs can call. **Where you would use this:** letting a phone app ask your server for data.

#### 1. A reception desk

> **Imagine:** Each visitor states what they want and the desk sends them to the right person.

```diagram
{"n":"A:GET /health:0:0|B:the matching function:0:1|C:!JSON reply:0:2","e":"A>B:route|B>C:"}
```

A `route` joins an address to a function. Save as `main.py`, then run `pip install "fastapi[standard]"` and `fastapi dev main.py`.

*Runs on your computer, not in this app.*

```py
from fastapi import FastAPI

app = FastAPI()

@app.get("/health")
def health():
    return {"status": "ok"}
```

Visiting `/health` returns the dictionary as JSON.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| two functions on one address and method | only the first is used |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `fastapi`, `pytest` | packages you install |

### 3. Validation

`Validation` checks input before you use it. **Where you would use this:** refusing an order for minus three items.

#### 1. A ticket checker

> **Imagine:** The checker looks at each ticket before letting anyone in.

```diagram
{"n":"A:request:0:0|B:valid?:0:1|C:!422 reason:0:2|D:use it:1:2","e":"A>B:|B>C:no|B>D:yes"}
```

Check each rule and say which one failed. FastAPI does this from type hints using `pydantic` models.

```python
def check(order):
    if not order.get("item"):
        return 422, "item is required"
    if order.get("qty", 0) < 1:
        return 422, "qty must be at least 1"
    return 200, "ok"

print(check({"item": "tea", "qty": 2}))  # (200, 'ok')
print(check({"item": "tea", "qty": 0}))  # (422, 'qty must be at least 1')
```

Bad input gets a clear answer. **Try changing** `item` to empty text.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| trusting what the client sends | check on the server |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. Database behind the API

The API takes requests, the logic decides and the database keeps. **Where you would use this:** listing and adding shop items.

#### 1. Waiter, kitchen, pantry

> **Imagine:** You speak to the waiter, never to the pantry.

```diagram
{"n":"A:route:0:0|B:function:0:1|C:!database:0:2","e":"A>B:calls|B>C:query"}
```

Keep database work in its own functions that routes call.

```python
import sqlite3

db = sqlite3.connect(":memory:")
db.execute("create table items (name text)")

def add_item(name):
    db.execute("insert into items values (?)", (name,))

def list_items():
    return [r[0] for r in db.execute("select name from items")]

add_item("tea")
print(list_items())  # ['tea']
```

A route would only call these two functions. **Try changing** by adding another item.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| one shared connection across threads on a real server | open one per request |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. Login and secrets

A `token` proves who is calling, and a `secret` is kept out of the code. **Where you would use this:** letting only staff add items.

#### 1. A wristband at a fair

> **Imagine:** You show your ticket once, get a wristband and show that at each ride.

```sequence
{"p":"C:Client|S:Server","m":"C>S:password|S>C:~token|C>S:request with token|S>C:~allowed"}
```

Read secrets from the environment, and compare them with `hmac.compare_digest`.

```python
import hmac, os

os.environ["API_KEY"] = "demo-only"

def allowed(sent):
    return hmac.compare_digest(sent, os.environ["API_KEY"])

print(allowed("demo-only"))  # True
print(allowed("guess"))      # False
```

The first line stands in for setting the variable outside the program. A real key is never written in code.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| a key pasted into the code or git | use environment variables, and replace a leaked key |
| storing passwords as typed | store a salted hash made by a password library |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Tests with pytest

A `test` calls your code and checks the answer. **Where you would use this:** making sure a change broke nothing.

#### 1. Taste before serving

> **Imagine:** The cook tastes the dish before it leaves the kitchen.

```diagram
{"n":"A:write a test:0:0|B:run it:0:1|C:!fix until it passes:0:2","e":"A>B:|B>C:fails"}
```

`assert` stops with an error when something is false.

```python
def total(prices):
    return sum(prices)

def test_total():
    assert total([10, 20]) == 30
    assert total([]) == 0

test_total()
print("passed")  # passed
```

On your computer, `pytest` finds and runs every `test_` function. **Try changing** 30 to 31.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| testing only the normal case | test empty and wrong input too |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `fastapi`, `pytest` | packages you install |

### 7. Deploy

`Deploying` puts your program on a server that stays on. **Where you would use this:** letting others use your API.

#### 1. Opening the shop

> **Imagine:** The same recipe, cooked in a kitchen that is open to everyone.

```diagram
{"n":"A:your code:0:0|B:container image:0:1|C:!running server:0:2","e":"A>B:build|B>C:run"}
```

A `Dockerfile` lists the steps to build the image.

*Runs on your computer, not in this app.*

```py
FROM python:3.14-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
CMD ["fastapi", "run", "main.py", "--port", "8000"]
```

Put `fastapi[standard]` in `requirements.txt`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| copying secrets into the image | pass them in when it runs |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| `fastapi`, `pytest` | packages you install |

## Module 11: Under the hood and concurrency

Before reading on, guess what this prints.

```predict
a = [1]
b = a
b += [2]
print(a, a is b)
```

### 1. How Python runs your code

Python first turns your file into `bytecode`, then an interpreter runs it. **Where you would use this:** understanding why a typo stops the file before it starts.

#### 1. A translator

> **Imagine:** A translator first turns a letter into simple notes, then reads the notes aloud one at a time.

```diagram
{"n":"A:your source:0:0|B:bytecode:0:1|C:!interpreter runs it:0:2","e":"A>B:compile|B>C:"}
```

`dis` shows the bytecode. The exact names differ between versions.

```python
import dis

code = compile("x = 1 + 2", "demo", "exec")
print(len(code.co_code) > 0)  # True
```

The line became bytes for the interpreter. **Try changing** the line and add `dis.dis(code)`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| expecting bytecode to be the same everywhere | it can change with each version |

#### Which Python version?

Everything here works in every Python 3 version.

### 2. Names, references, mutability

Names refer to objects. A `mutable` object can change under every name that refers to it. **Where you would use this:** avoiding a list that changes unexpectedly.

#### 1. Two labels, one box

> **Imagine:** Stick two labels on one box; whatever goes in is found under both.

```diagram
{"n":"A:a:0:0|B:b:1:0|C:!one list:0:1","e":"A>C:|B>C:"}
```

`is` asks whether two names mean the same object.

```python
a = [1, 2]
b = a
c = a.copy()
b.append(3)
print(a)       # [1, 2, 3]
print(c)       # [1, 2]
print(a is b)  # True
```

`b` shared the list; `c` got its own. **Try changing** `b = a` to `b = list(a)`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `[[0] * 2] * 3` | the rows are one list; use a comprehension |

#### Which Python version?

Everything here works in every Python 3 version.

### 3. Iterators and generators

A `generator` hands out values one at a time and remembers where it was. **Where you would use this:** reading a file too large to hold at once.

#### 1. A ticket dispenser

> **Imagine:** The dispenser gives the next ticket only when someone pulls one.

```sequence
{"p":"L:Loop|G:Generator","m":"L>G:next|G>L:~value 1|L>G:next|G>L:~value 2"}
```

`yield` gives a value and pauses.

```python
def tickets(n):
    for i in range(1, n + 1):
        yield i

gen = tickets(3)
print(next(gen))  # 1
print(list(gen))  # [2, 3]
```

The first ticket was already used. **Try changing** 3 to 5.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using a generator twice | it is empty after one pass |

#### Which Python version?

Everything here works in every Python 3 version.

### 4. Decorators

A `decorator` wraps a function to add behaviour around it. **Where you would use this:** logging or timing many functions.

#### 1. Gift wrap with a card

> **Imagine:** The gift is unchanged; the wrapping adds something around it.

```diagram
{"n":"A:call:0:0|B:wrapper does extra:0:1|C:!original function:0:2","e":"A>B:|B>C:"}
```

`@name` above a `def` applies the decorator.

```python
from functools import wraps

def shout(fn):
    @wraps(fn)
    def wrapper(*args):
        return fn(*args).upper()
    return wrapper

@shout
def greet(name):
    return f"hi {name}"

print(greet("asha"))  # HI ASHA
```

`greet` now passes through `wrapper`. **Try changing** `upper` to `title`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| forgetting to return the result | the decorated function gives `None` |

#### Which Python version?

Everything here works in every Python 3 version.

### 5. async and await

`async` code can wait for many slow things at once on a single thread. **Where you would use this:** calling three services together.

#### 1. One waiter, many tables

> **Imagine:** A waiter takes an order and serves another table while the kitchen cooks.

```sequence
{"p":"W:Waiter|K:Kitchen","m":"W>K:order A|W>K:order B|K>W:~A ready|K>W:~B ready"}
```

`await` pauses one task so another can run. In this app `asyncio.run` handles timers and tasks only.

```python
import asyncio

async def fetch(name):
    await asyncio.sleep(0.2)
    return name

async def main():
    print(await asyncio.gather(fetch("a"), fetch("b"), fetch("c")))

asyncio.run(main())
# ['a', 'b', 'c']
```

The three waits overlap, so it takes about 0.2 seconds, not 0.6. **Try changing** 0.2 to 1.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `time.sleep` inside async code | it blocks everyone; use `await asyncio.sleep` |
| forgetting `await` | you get a coroutine object, not the result |

#### Which Python version?

Everything here works in every Python 3 version.

### 6. Threads, processes, the GIL

`Threads` share memory, `processes` do not. In the usual build, the `GIL` lets one thread run Python code at a time. **Where you would use this:** choosing how to speed up a slow job.

#### 1. One knife or many

> **Imagine:** Cooks sharing one knife take turns; cooks with their own kitchens work at once.

```diagram
{"n":"A:mostly waiting?:0:0|B:threads or async:1:0|C:!processes:0:1","e":"A>B:yes|A>C:no"}
```

Threads help with waiting. Processes help with heavy calculation. A free-threaded build of 3.14 can run without the GIL.

*Runs on your computer, not in this app.*

```py
from concurrent.futures import ThreadPoolExecutor

with ThreadPoolExecutor() as pool:
    print(list(pool.map(len, ["tea", "coffee"])))
```

On your computer it prints `[3, 6]`.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| threads to speed up heavy sums in the usual build | use processes |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| free-threaded build officially supported | 3.14 |

### 7. Performance

Measure first, then change the slow part. **Where you would use this:** fixing a report that takes minutes.

#### 1. Find the slow queue

> **Imagine:** A shop manager watches which queue is slow before hiring anyone.

```diagram
{"n":"A:measure:0:0|B:change one thing:0:1|C:!measure again:0:2","e":"A>B:|B>C:"}
```

A `set` or `dict` finds an item without checking every entry. `timeit` measures.

```python
import timeit

setup = "data = list(range(20000)); fast = set(data)"
slow = timeit.timeit("19999 in data", setup, number=200)
quick = timeit.timeit("19999 in fast", setup, number=200)
print(quick < slow)  # True
```

The set was quicker for this lookup. **Try changing** 20000 to 200.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| guessing what is slow | profile with `cProfile` |

#### Which Python version?

Everything here works in every Python 3 version.

### 8. New in 3.14 and 3.15

Recent versions add tools that older code does not have. **Where you would use this:** reading new code without surprise.

#### 1. A renovated house

> **Imagine:** The house is familiar, with a few new fittings.

```diagram
{"n":"A:3.14 t-strings:0:0|B:!3.15 lazy imports:0:1","e":"A>B:then"}
```

A `t-string` keeps the text and the values apart, so code can check them before joining.

```python
name = "Asha"
t = t"Hi {name}!"
print(t.strings)                 # ('Hi ', '!')
print(t.interpolations[0].value)  # Asha
```

Unlike an f-string, nothing is joined yet. **Try changing** `name`.

#### 2. Three changes in 3.15

> **Imagine:** New fittings that you use only when you need them.

```diagram
{"n":"A:lazy import:0:0|B:frozendict:0:1|C:!UTF-8 by default:0:2","e":"A>B:|B>C:"}
```

`lazy import` waits to load a module until first use, and `frozendict` is a dictionary that cannot change. This app runs 3.14, so try these on 3.15.

*Runs on your computer, not in this app.*

```py
lazy import json

prices = frozendict(tea=15)
print(json.dumps(dict(prices)))
```

It prints the price as JSON.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| using new syntax on an old Python | check the version first |

#### Which Python version?

| Feature | Applies from |
| --- | --- |
| t-strings | 3.14 |
| `lazy import`, `frozendict`, UTF-8 default | 3.15 |
