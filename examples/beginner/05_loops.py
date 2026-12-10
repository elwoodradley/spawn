# 5. Repeating things
#
# A for loop repeats lines a set number of times.
# range(5) counts 0, 1, 2, 3, 4.

for number in range(5):
    print(f"This is line {number}")

print()  # an empty line

# range(1, 11) counts from 1 up to 10. It stops before 11.
print("The 7 times table:")
for number in range(1, 11):
    print(f"7 x {number} = {7 * number}")

print()

# A while loop repeats for as long as something is true.
countdown = 5
while countdown > 0:
    print(countdown)
    countdown = countdown - 1
print("Lift off!")

# Try this: change the 7 to another number to get a different table.
