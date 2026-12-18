# Spec: order discount

- AC-1: Orders with subtotal below 100 get no discount.
- AC-2: Orders with subtotal from 100 up to and including 500 get 10% off.
- AC-3: Orders with subtotal above 500 get 20% off.
- AC-4: A negative subtotal throws `RangeError("subtotal must be >= 0")`.
- AC-5: The result is rounded to 2 decimal places.
