# Python Mastery: course design

Status: design only. No app code or course content is built yet.
Baseline: **Python 3.15** (released 9 October 2026). Lessons use features that also work on 3.12 and later unless a section says otherwise.

---

## 1. Who it is for

| Learner | What they need from us |
| --- | --- |
| Non-technical beginner (office, operations, testing, management) | everyday words first, pictures, no setup, small wins |
| Student or career switcher | steady practice, projects to show |
| Developer from another language | a fast path, comparisons, pitfalls |

**Promise:** by the end a learner can read a Python program, automate a boring task, work with files and data, call a web service, and build a small API.

**Three tracks over the same content**

| Track | Modules | Goal |
| --- | --- | --- |
| Everyday Automator | 1–6, 8 | tidy files, spreadsheets and reports |
| Data Explorer | 1–6, 8, 9 | answer questions from data |
| Backend Builder | 1–11 | build and test a web API |

---

## 2. Content rules (same as the Java course, adapted)

Source: `content/authoring-rules.md`. These apply to every section.

1. **One sentence** saying what the section is about.
2. **Every sub-concept gets its own `> **Imagine:**` story**: everyday life, one to three sentences, no jargon inside the story, matching the picture or code that follows.
3. **Every concept gets a `diagram` or a `sequence` block.** Diagram for structure and states; sequence for a conversation or timeline. Never two back to back.
4. **Numbered `####` headings** for sub-concepts.
5. **Tables** for comparisons and "when to use which".
6. **Code** is short (under 30 lines), one idea per block, output shown as a `# comment`, followed by one sentence saying why. Every block is run before it is committed.
7. **Backticks** on the first use of each technical word under a heading.
8. Every section ends with **Common mistakes**, then **Which Python version?** (list only versions worth knowing).
9. The exercise that follows a section uses **only** what the section taught.
10. No summaries, no walls of bullets, no filler phrases.

### Extra rules for non-technical readers

| Rule | Example |
| --- | --- |
| Say it in plain words before the technical name | "a labelled box, called a `variable`" |
| Show what you will see before explaining it | output first, then the reason |
| Read every error message aloud in English | `NameError` means "I do not know that word" |
| One new idea per screen | loops and lists are not introduced together |
| "Try changing this" after each code block | "change 3 to 10 and predict the output" |
| "Where you would use this" line in every section | "totting up a month of expenses" |

---

## 3. Visuals and interaction

| Element | Where | Reuses from the app |
| --- | --- | --- |
| Imagine cards | every sub-concept | existing |
| Flow and sequence diagrams | every concept | existing `diagram` / `sequence` blocks |
| In-browser IDE | every exercise | `Workspace`, with Python run by Pyodide (new) |
| **Step-through visualiser** | modules 1–5 | new: play, pause, speed; boxes for variables, arrows for references |
| Predict-then-run cards | start of each module | new: guess the output, then run it |
| Fix-the-bug labs | end of each module | new: broken program plus error message |
| Quiz per module | after the last section | existing quiz pattern |

Animations follow the Mule and DevOps labs: they can be paused, have speed control where they play in steps, and switch off under reduced motion. Everything stays usable at 390 px wide and 150% text.

---

## 4. Module map

Each row is one section: its story, its picture and its practice.

### Module 1: Meet Python (for everyone)

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Why Python exists | a language written to read like a recipe | timeline diagram | quiz |
| 2 | What a program is | a to-do list followed exactly | flow: input, steps, output | reorder the steps |
| 3 | Your first line | telling a parrot what to say | sequence: you, Python, screen | print a greeting |
| 4 | Errors are messages | a satnav saying "no such road" | flow: run, error, fix | fix three typos |

### Module 2: Values and names

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Variables | sticky labels on jars | label-to-value diagram | swap two values |
| 2 | Numbers and money | a calculator that keeps fractions | type tree | split a bill |
| 3 | Text | beads on a string | index diagram | make initials |
| 4 | f-strings | a letter with blanks | template-to-result flow | print a receipt |
| 5 | True, False, None | a light switch and an empty chair | truth table | eligibility check |
| 6 | Asking the user | a form at a counter | sequence | age in months |

### Module 3: Decisions and repeating

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | if, elif, else | road signs at a junction | decision diagram | ticket price |
| 2 | and, or, not | two keys for one locker | truth table | login rule |
| 3 | for loops | stamping each letter in a pile | loop diagram | total a basket |
| 4 | while loops | stirring until it thickens | loop with exit | guess the number |
| 5 | break and continue | skipping a bad apple | flow | stop at first match |
| 6 | match | a post room sorting by label | branch diagram | menu command |

### Module 4: Collections

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Lists | a shopping list you can edit | indexed boxes | manage a queue |
| 2 | Tuples | a printed train ticket | locked boxes | return two values |
| 3 | Dictionaries | a phone book | key-to-value diagram | price lookup |
| 4 | Sets | a guest list with no repeats | overlap diagram | find duplicates |
| 5 | Slicing | cutting a loaf | range diagram | last three orders |
| 6 | Comprehensions | a sieve and a stamp in one move | pipeline diagram | filter names |
| 7 | Which one to use | choosing a container in a kitchen | decision diagram | quiz |

### Module 5: Functions and modules

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Functions | a coffee machine button | input-output flow | tax calculator |
| 2 | Arguments and defaults | a sandwich order with "the usual" | call diagram | greet with options |
| 3 | Scope | what is said in a room stays there | nested boxes | fix a name error |
| 4 | Imports | borrowing a tool from a neighbour | module graph | use `datetime` |
| 5 | Packages, venv, pip | a separate toolbox per job | environment diagram | read a requirements file |
| 6 | Lambdas and sorting | a sorting instruction on a note | pipeline | sort by price |

### Module 6: Files, errors and tidy code

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Reading and writing files | a notebook you open and close | sequence | count lines |
| 2 | Paths | a postal address | folder tree | find all reports |
| 3 | CSV and JSON | a table and a nested form | two-shape diagram | expenses total |
| 4 | Exceptions | a safety net under a trapeze | try flow | handle bad input |
| 5 | with blocks | a door that closes itself | sequence | safe writer |
| 6 | Logging and debugging | a flight recorder | timeline | trace a bug |

### Module 7: Objects and types

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Classes and objects | a cookie cutter and cookies | class-to-object diagram | bank account |
| 2 | Methods and `self` | each cookie knows its own icing | call sequence | deposit, withdraw |
| 3 | Inheritance and composition | a family trait or a fitted part | two diagrams | shapes |
| 4 | Dataclasses | a pre-printed form | structure diagram | order record |
| 5 | Special methods | teaching a new item to answer "how big?" | dispatch diagram | printable basket |
| 6 | Type hints | labels on kitchen jars | checker flow | annotate a function |

### Module 8: Automating everyday work

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | Organising folders | a clerk filing papers | before and after tree | sort downloads |
| 2 | Spreadsheets | an assistant who never tires | flow | merge two sheets |
| 3 | Dates and schedules | a wall calendar | timeline | due-date reminder |
| 4 | Text patterns (regex) | a metal detector for a shape of text | match diagram | pull phone numbers |
| 5 | Calling a web service | ordering from a menu | sequence | fetch and summarise |
| 6 | Command-line tools | a vending machine with options | flow | build a small tool |

### Module 9: Data and databases

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | SQLite | a filing cabinet in one drawer | table diagram | store contacts |
| 2 | Safe queries | a form that accepts answers, never orders | sequence | block an injection |
| 3 | pandas tables | a spreadsheet you can instruct | pipeline | group sales |
| 4 | Cleaning data | washing vegetables | flow | fix messy rows |
| 5 | Charts | a picture instead of a ledger | data-to-chart flow | monthly chart |

### Module 10: Build web APIs

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | How the web talks | posting a letter and getting a reply | sequence | read status codes |
| 2 | First API | a reception desk | request flow | health route |
| 3 | Validation | a ticket checker | decision flow | reject bad orders |
| 4 | Database behind the API | waiter, kitchen, pantry | layered diagram | list and add items |
| 5 | Login and secrets | a wristband at a fair | sequence | protect a route |
| 6 | Tests with pytest | tasting before serving | test cycle | test a route |
| 7 | Deploy | opening the shop | pipeline diagram | read a Dockerfile |

### Module 11: Under the hood and concurrency

| # | Section | Imagine | Visual | Practice |
| --- | --- | --- | --- | --- |
| 1 | How Python runs your code | a translator reading line by line | pipeline diagram | quiz |
| 2 | Names, references, mutability | two labels on one box | reference diagram | fix a shared list |
| 3 | Iterators and generators | a ticket dispenser | sequence | read a huge file |
| 4 | Decorators | gift wrap that adds a card | wrapper diagram | timing decorator |
| 5 | async and await | one waiter, many tables | sequence | fetch three at once |
| 6 | Threads, processes, the GIL | cooks sharing one knife or owning their own | comparison diagram | choose the right tool |
| 7 | Performance | finding the slow queue in a shop | profiling flow | speed up a lookup |
| 8 | New in 3.14 and 3.15 | renovations in a familiar house | timeline | quiz |

**Total: 11 modules, 67 sections.**

---

## 5. Two sample lessons in the final format

These show the tone and layout. They move into `content/python/roadmap.md` when the build starts.

### Variables

A `variable` is how a program remembers something so it can use it again. **Where you would use this:** keeping a customer's name or a running total.

#### 1. A name stuck on a value

> **Imagine:** You write "sugar" on a sticky note and put it on a jar. From then on you ask for the jar by the note.

```diagram
{"n":"N:price:0:0|V:!250:1:0","e":"N>V:points to"}
```

The name is on the left, the value on the right. The `=` sign means "stick this name on that value". It does not mean "is equal to" as in maths.

```python
price = 250
print(price)      # 250
print(price * 3)  # 750
```

Python looks up the value behind `price` each time you use the name. **Try changing** 250 to 99 and predict both lines.

#### 2. Moving the label

> **Imagine:** You peel the note off one jar and put it on another. The first jar is still there, it has just lost its note.

```diagram
{"n":"A:250:0:0|N:price:1:1|B:!300:2:0","e":"N>A:before|N>B:after"}
```

Giving the same name a new value moves the label.

```python
price = 250
old_price = price
price = 300
print(old_price, price)  # 250 300
```

`old_price` was stuck on 250 before the label `price` moved, so it stays there.

| You write | It means |
| --- | --- |
| `total = 0` | start remembering a total |
| `total = total + 5` | work out the new number, then move the label |
| `total += 5` | the same, written shorter |

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| `print(Price)` when you wrote `price` | names are case-sensitive; `NameError` means "I do not know that word" |
| `2nd_price = 5` | a name cannot start with a digit |
| `if price = 5:` | use `==` to ask a question, `=` to give a name |

### Lists

A `list` keeps many values in order under one name. **Where you would use this:** a to-do list or the orders waiting today.

#### 1. Numbered places

> **Imagine:** A row of lockers numbered from zero. You open one by saying its number.

```diagram
{"n":"L:queue:0:0|A:0 Asha:1:0|B:1 Ravi:2:0|C:!2 Meena:3:0","e":"L>A:first|A>B:next|B>C:next"}
```

Counting starts at 0, so the third person is at place 2.

```python
queue = ["Asha", "Ravi", "Meena"]
print(queue[0])   # Asha
print(queue[-1])  # Meena
print(len(queue)) # 3
```

A negative number counts from the end, so `-1` is the last one. **Try changing** `queue[0]` to `queue[3]` and read the error aloud.

#### 2. Joining and leaving

> **Imagine:** A queue at a bakery: people join at the back and are served from the front.

```sequence
{"p":"P:Program|Q:queue","m":"P>Q:append Kabir|P>Q:pop first|Q>P:~Asha"}
```

`append` adds to the end. `pop(0)` removes the first item and hands it to you.

```python
queue = ["Asha", "Ravi"]
queue.append("Kabir")
served = queue.pop(0)
print(served)  # Asha
print(queue)   # ['Ravi', 'Kabir']
```

The list itself changed, which is why the second line of output no longer has Asha.

#### Common mistakes

| Mistake | Fix |
| --- | --- |
| asking for place 3 in a list of 3 | the last place is `len(queue) - 1` |
| `queue = queue.append("x")` | `append` returns `None`; just call it |
| `copy = queue` | both names share one list; use `queue.copy()` |

---

## 6. Exercise format

Same as the other courses: one `.txt` file per exercise in `content/exercises/python/`, three-level hints, a starter that does not pass and a solution that does.

```text
id: py-serve-queue
module: 4
after: 1
title: Serve the next customer
level: Easy
@@ task
Write `serve(queue)`: remove the first name from the list and return it.
@@ hint
Hint 1: you need to take something out, not just look at it.
Hint 2: look at `pop`.
Hint 3: give `pop` the position of the first item and return the result.
@@ expect
Asha
['Ravi']
@@ starter
def serve(queue):
    # step 1: take out the first name
    # step 2: give it back
    return None

names = ["Asha", "Ravi"]
print(serve(names))
print(names)
@@ solution
def serve(queue):
    return queue.pop(0)

names = ["Asha", "Ravi"]
print(serve(names))
print(names)
```

---

## 7. Practice beyond lessons

| Part | Content | Count |
| --- | --- | --- |
| Interview problems | the Java problem list, mapped to Python | 100+ |
| Code review anti-patterns | problem, why it hurts, fix | 50 |
| Real situations | "the script worked yesterday", "the report is wrong" | 30 |
| Projects | expense tracker, file organiser, report mailer (simulated), inventory API | 4 |

---

## 8. Build plan

One commit per step, pushed to `main`, each passing the existing gate.

| Step | Work |
| --- | --- |
| 1 | Add `python` as a `CourseId`, `content/python/roadmap.md`, Module 1; progress offset 601+ |
| 2 | Run Python in the IDE with Pyodide in a worker, loaded only when first used |
| 3 | Exercise loading and `verify:python` (solution passes, starter does not, lesson code runs) |
| 4 | Modules 2–6, one commit per module |
| 5 | Step-through visualiser and predict-then-run cards |
| 6 | Modules 7–11 |
| 7 | Problems, anti-patterns, situations, projects |

### To check before building

| Question | Why it matters |
| --- | --- |
| Which Python version does the chosen Pyodide release run? | lessons must not use features the browser cannot run |
| Which packages (pandas, pytest, a web framework) load in the browser? | modules 9 and 10 may need a simulator, as the Mule lab does |
| Download size on a phone | the page must say so before a large first load |
