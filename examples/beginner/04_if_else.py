# 4. Making decisions
#
# if runs some lines only when something is true.
# elif means "otherwise, if". else means "otherwise".
# The lines that belong to each one are indented (moved right).
# < means "is less than".

temperature = float(input("What is the temperature in °C? "))

if temperature < 0:
    print("It is freezing. Wear a coat and gloves.")
elif temperature < 15:
    print("It is cold. Wear a coat.")
elif temperature < 25:
    print("It is mild. A jumper will do.")
else:
    print("It is hot. Drink some water.")

print("Have a good day!")

# Try this: run it a few times with different temperatures.
# Which line prints every time, and why?
