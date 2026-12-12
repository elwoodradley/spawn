# 8. A guessing game
#
# This puts the earlier ideas together: variables, input, if and a loop.
# The computer picks a number and you guess until you get it.

# random is a toolbox that comes with Python. import makes it available.
import random

# randint(1, 20) picks a whole number from 1 to 20.
secret = random.randint(1, 20)
guesses = 0

print("I am thinking of a number between 1 and 20.")

# Start with a guess that cannot be right, so the loop runs at least once.
guess = 0
# != means "is not equal to".
while guess != secret:
    guess = int(input("Your guess: "))
    guesses = guesses + 1

    if guess < secret:
        print("Too low.")
    elif guess > secret:
        print("Too high.")

print(f"Correct! The number was {secret}.")
print(f"You took {guesses} guesses.")

# Try this: change 20 to 100 to make the game harder.
