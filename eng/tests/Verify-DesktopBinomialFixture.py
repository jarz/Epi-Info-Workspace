import argparse
import csv
import math
from fractions import Fraction
from pathlib import Path


def tail_numerator(n, x, numerator, denominator):
    return sum(
        math.comb(n, k) * numerator**k * (denominator - numerator)**(n - k)
        for k in range(x, n + 1)
    )


def verify_confidence_limits(n, x, lower, upper, row):
    if not 0 <= lower <= upper <= n:
        raise ValueError(f"Row {row}: invalid confidence limits")
    if (x == 0 and lower != 0) or (x == n and upper != n):
        raise ValueError(f"Row {row}: incorrect confidence limit at boundary")

    denominator = 2 * n
    for label, observed, threshold, quantile in (
        ("lower", lower, x, 1),
        ("upper", upper, x + 1, 39),
    ):
        if (label == "lower" and x == 0) or (label == "upper" and x == n):
            continue

        low = max(0, 2 * observed - 1)
        high = min(denominator, 2 * observed + 1)
        target = quantile * denominator**n
        low_comparison = 40 * tail_numerator(n, threshold, low, denominator) - target
        high_comparison = 40 * tail_numerator(n, threshold, high, denominator) - target
        # A midpoint ties to the even integer, as in Math.Round.
        if low_comparison > 0 or high_comparison < 0 or (
            observed % 2 and (low_comparison == 0 or high_comparison == 0)
        ):
            raise ValueError(f"Row {row}: incorrect rounded {label} confidence limit {observed}")


def verify(path):
    tolerance = Fraction(51, 10**12)
    maximum_errors = [Fraction(0) for _ in range(6)]
    count = 0

    with path.open(newline="", encoding="utf-8") as fixture:
        for count, row in enumerate(csv.reader(fixture), 1):
            if len(row) == 12 and row[-1] == "":
                row.pop()
            if len(row) != 11:
                raise ValueError(f"Row {count}: expected 11 columns, got {len(row)}")

            x, n = int(row[0]), int(row[1])
            p = Fraction(row[2])
            if n <= 0 or not 0 <= x <= n or not 0 <= p <= 1:
                raise ValueError(f"Row {count}: invalid binomial parameters")

            a, b = p.numerator, p.denominator
            weights = [math.comb(n, k) * a**k * (b - a)**(n - k) for k in range(n + 1)]
            denominator = b**n
            less = sum(weights[:x])
            equal = weights[x]
            greater = sum(weights[x + 1 :])
            expected = [
                Fraction(less, denominator),
                Fraction(less + equal, denominator),
                Fraction(equal, denominator),
                Fraction(equal + greater, denominator),
                Fraction(greater, denominator),
                min(Fraction(1), Fraction(2 * min(less + equal, equal + greater), denominator)),
            ]
            for column, exact in enumerate(expected):
                error = abs(Fraction(row[column + 3]) - exact)
                maximum_errors[column] = max(maximum_errors[column], error)
                if error > tolerance:
                    raise ValueError(f"Row {count}, probability column {column + 4}: error {float(error):.12g}")

            verify_confidence_limits(n, x, int(row[9]), int(row[10]), count)

    if count != 5000:
        raise ValueError(f"Expected 5000 fixture rows, got {count}")
    print(f"Verified {count} rows, {count * 6} probabilities and {count * 2} rounded confidence limits.")
    print("Maximum absolute errors: " + ", ".join(f"{float(error):.12g}" for error in maximum_errors))


if __name__ == "__main__":
    default_fixture = Path(__file__).resolve().parents[3] / "Epi-Info-Community-Edition" / "Epi.UnitTests" / "Data" / "BinomialTests.csv"
    parser = argparse.ArgumentParser(description="Independently verify Desktop's binomial probability fixture.")
    parser.add_argument("--fixture", type=Path, default=default_fixture)
    verify(parser.parse_args().fixture)
