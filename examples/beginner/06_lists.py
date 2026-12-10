# 6. Lists
#
# A list holds several values in order, inside square brackets.

fruits = ["apple", "banana", "cherry"]

print(fruits)
print(f"There are {len(fruits)} fruits.")

# Each item has a position, starting at 0.
print(f"The first fruit is {fruits[0]}.")
print(f"The last fruit is {fruits[2]}.")

# append() adds an item to the end.
fruits.append("mango")
print(f"Now there are {len(fruits)} fruits.")

# A for loop can go through every item.
for fruit in fruits:
    print(f"I like {fruit}.")

# Lists of numbers can be added up.
scores = [8, 5, 10, 7]
total = sum(scores)
average = total / len(scores)
print(f"Total: {total}")
print(f"Average: {average}")

# Try this: add your own fruit to the list at the top.
