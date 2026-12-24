## Expense Tracker
Level: Beginner
Stack: Python, lists, dictionaries, CSV

### What it should do
Record what you spend, group it by category and show the month total. Use it on your own computer so the file is saved.

### How the tech flows
1. Ask for amount, category and date with `input`.
2. Turn the amount into a number and reject text.
3. Add a dictionary to a list, then save the list with the `csv` module.
4. Read the file back and total by category.

### Problems it solves
- Forgetting where the money went.
- Totals that are wrong because text was added instead of numbers.

## File Organiser
Level: Beginner to Intermediate
Stack: Python, pathlib, shutil

### What it should do
Sort a messy folder into folders by file type. It needs real files, so it runs on your own computer, not in the app.

### How the tech flows
1. List the files with `pathlib`.
2. Look up the target folder from the file ending in a dictionary.
3. Print the planned moves first, and move only after you confirm.
4. Skip names that already exist instead of overwriting.

### Problems it solves
- A Downloads folder that nobody can search.
- Losing a file by overwriting it.

## Report Mailer (simulated)
Level: Intermediate
Stack: Python, CSV, f-strings, email.message

### What it should do
Build one summary message per person from a sales file and print it instead of sending it.

### How the tech flows
1. Read the rows from the CSV file.
2. Group the rows by email address.
3. Fill a message with `email.message.EmailMessage`.
4. Print each message so you can check it before any real sending.

### Problems it solves
- Writing the same report by hand every week.
- Sending the wrong figures to the wrong person.

## Inventory API
Level: Intermediate
Stack: Python, FastAPI, SQLite

### What it should do
A small web service to add products, sell them and list low stock. It runs on your own computer.

### How the tech flows
1. A request arrives at a route such as `POST /products`.
2. The input is checked before it is used.
3. SQLite stores the product.
4. A sale reduces stock in one transaction and refuses to go below zero.

### Problems it solves
- Two lists of stock that disagree.
- Selling items that are not there.

