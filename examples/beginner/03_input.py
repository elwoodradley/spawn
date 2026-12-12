# 3. Asking a question
#
# input() asks a question and waits for an answer.
# When you run this, the question appears in the results with a box
# next to it. Type your answer there, then press Enter.

name = input("What is your name? ")
print(f"Nice to meet you, {name}!")

# input() always gives you text. To do maths with an answer,
# turn it into a number with int() (whole numbers) or float() (decimals).
age = int(input("How old are you? "))
print(f"In ten years you will be {age + 10}.")

# Try this: ask for a favourite colour and print a sentence about it.
