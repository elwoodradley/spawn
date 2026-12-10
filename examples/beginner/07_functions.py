# 7. Functions
#
# A function is a set of lines with a name. You write it once with def,
# then use ("call") it as many times as you like.


def say_hello(name):
    print(f"Hello, {name}!")


say_hello("Sam")
say_hello("Priya")


# A function can work something out and give the answer back with return.
def area_of_rectangle(width, height):
    return width * height


kitchen = area_of_rectangle(3, 4)
bedroom = area_of_rectangle(5, 4)

print(f"The kitchen is {kitchen} square metres.")
print(f"The bedroom is {bedroom} square metres.")
print(f"Together they are {kitchen + bedroom} square metres.")

# Try this: write a function called double that returns a number times 2,
# then print double(21).
