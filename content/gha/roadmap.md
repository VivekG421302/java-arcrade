# PART 1: TIMELINE KEEPER

## Module 1: Commits and branches

### 1. You are the Keeper

`Git` saves the history of a project. In this course you are the Keeper: the branch called `main` is the one true timeline, and your job is to keep it correct. The project you guard is **The Archive**, a small list of historical events.

> **Imagine:** A diary written in ink. You never rub out a page, you add the next one, and you can always read back.

The story words are only a picture. Commands and errors always use the real Git words.

> **What is simulated:** the **Timeline lab** (the terminal button at the top, beside your lesson) uses a pretend Git inside your browser. The commands below also work with real Git on your computer.

### 2. A commit is a saved moment

A `commit` is a snapshot of your files, with a message and a link to the commit before it. A change passes through three places.

```diagram
{"n":"A:Working files:0:0|B:Staging area:0:1|C:!Commit history:0:2","e":"A>B:git add|B>C:git commit"}
```

```bash
echo "moonLanding = 1969" > events.txt
git add events.txt
git commit -m "Record the Moon landing"
```

`git commit` saves only what you staged. If you edit the file again after `git add`, that newer edit is not in the commit until you add it again.

### 3. Looking around

```bash
git status
git log --oneline
git diff
```

`git status` says what is changed and what is staged. `git log --oneline` lists commits, newest first. `git diff` shows edits you have not staged yet.

### 4. Branches are alternate timelines

A `branch` is a movable name pointing at one commit. Creating one copies no files. `HEAD` marks where you are now, and a new commit moves the current branch forward.

```bash
git switch -c timeline/apollo
echo "apollo11 = crewed" >> events.txt
git commit -am "Add crew note"
git switch main
```

After the last line the crew note is gone from your files. It is safe on `timeline/apollo`, and `main` never saw it.

```diagram
{"n":"A:Start:0:0|B:!main:0:1|C:apollo:1:1","e":"A>B|A>C:branch"}
```

`git commit -am` stages and commits files Git already tracks. A brand new file still needs `git add`.

### 5. Sharing a timeline

`origin` is the usual name for the copy of the repository on a server such as GitHub. A commit stays on your computer until you push it.

```bash
git push -u origin timeline/apollo
```

`-u` links your branch to the one on `origin`, so later a plain `git push` is enough.
