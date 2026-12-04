import argparse
import csv
import math
from fractions import Fraction
from pathlib import Path
from statistics import NormalDist


def verify_value(actual, text, tolerance, iteration, column):
    error = abs(actual - float(text))
    if not math.isfinite(error) or error > tolerance:
        raise ValueError(f"Iteration {iteration}, column {column + 1}: error {error:.12g}")


def conditional_tail_comparison(weights, observed, odds, lower):
    low, high = weights[0][0], weights[-1][0]
    terms = [
        (k, weight * odds.numerator ** (k - low) * odds.denominator ** (high - k))
        for k, weight in weights
    ]
    total = sum(weight for _, weight in terms)
    tail = sum(weight for k, weight in terms if (k <= observed if lower else k >= observed))
    return 40 * tail - total


def verify_fisher_limit(weights, observed, text, lower_limit, iteration, column):
    expected = Fraction(text)
    tolerance = Fraction(1, 10**9)
    if expected <= tolerance:
        raise ValueError(f"Iteration {iteration}, column {column + 1}: invalid Fisher limit")
    left = conditional_tail_comparison(weights, observed, expected - tolerance, not lower_limit)
    right = conditional_tail_comparison(weights, observed, expected + tolerance, not lower_limit)
    if (lower_limit and (left > 0 or right < 0)) or (
        not lower_limit and (left < 0 or right > 0)
    ):
        raise ValueError(f"Iteration {iteration}, column {column + 1}: incorrect Fisher limit")


def verify(data_directory):
    counts = {}
    with (data_directory / "LogisticTestData.csv").open(newline="", encoding="utf-8") as fixture:
        rows = csv.reader(fixture)
        if next(rows, None) != ["ITERATION", "ID", "DEPVAR", "INDEPVAR1", "INDEPVAR2"]:
            raise ValueError("Unexpected 2x2 input header")
        for line, row in enumerate(rows, 2):
            if len(row) != 5:
                raise ValueError(f"Input row {line}: expected 5 columns")
            iteration, outcome, exposure = int(row[0]), int(row[2]), int(row[3])
            if outcome not in (0, 1) or exposure not in (0, 1):
                raise ValueError(f"Input row {line}: expected binary outcome and exposure")
            cells = counts.setdefault(iteration, [0, 0, 0, 0])
            cells[(0 if exposure else 1) if outcome else (2 if exposure else 3)] += 1

    with (data_directory / "TwoBy2Stats.csv").open(newline="", encoding="utf-8") as fixture:
        expected = list(csv.reader(fixture))
    if len(expected) != 100 or set(counts) != set(range(100)):
        raise ValueError("Expected 100 input tables and 100 reference rows")

    z = NormalDist().inv_cdf(0.975)
    for iteration, row in enumerate(expected):
        if len(row) == 18 and row[-1] == "":
            row.pop()
        if len(row) != 17 or int(row[0]) != iteration:
            raise ValueError(f"Unexpected reference row for iteration {iteration}")
        a, b, c, d = counts[iteration]
        n = a + b + c + d
        if n != 100 or min(a, b, c, d) <= 0:
            raise ValueError(f"Iteration {iteration}: expected 100 observations and positive cells")

        determinant = a * d - b * c
        denominator = (a + b) * (c + d) * (a + c) * (b + d)
        pearson = Fraction(n * determinant**2, denominator)
        mantel = pearson * Fraction(n - 1, n)
        yates = Fraction(n * max(0, 2 * abs(determinant) - n) ** 2, 4 * denominator)
        odds = Fraction(a * d, b * c)
        risk = Fraction(a * (c + d), c * (a + b))
        odds_se = math.sqrt(sum(1 / cell for cell in (a, b, c, d)))
        risk_se = math.sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d))

        row_total, column_total = a + b, a + c
        low = max(0, row_total - (n - column_total))
        high = min(row_total, column_total)
        weights = [
            (k, math.comb(column_total, k) * math.comb(n - column_total, row_total - k))
            for k in range(low, high + 1)
        ]
        total = math.comb(n, row_total)
        observed_weight = dict(weights)[a]
        lower = sum(weight for k, weight in weights if k <= a)
        upper = sum(weight for k, weight in weights if k >= a)
        one_sided = Fraction(min(lower, upper), total)
        two_sided = Fraction(sum(weight for _, weight in weights if weight <= observed_weight), total)

        values = {
            1: float(pearson),
            2: math.erfc(math.sqrt(float(pearson) / 2)),
            3: float(mantel),
            4: math.erfc(math.sqrt(float(mantel) / 2)),
            5: float(yates),
            6: math.erfc(math.sqrt(float(yates) / 2)),
            7: float(odds),
            8: float(odds) * math.exp(-z * odds_se),
            9: float(odds) * math.exp(z * odds_se),
            10: float(risk),
            11: float(risk) * math.exp(-z * risk_se),
            12: float(risk) * math.exp(z * risk_se),
            15: float(one_sided),
            16: float(two_sided),
        }
        for column, actual in values.items():
            tolerance = 5e-10 if column in (15, 16) else 5.1e-11
            verify_value(actual, row[column], tolerance, iteration, column)
        verify_fisher_limit(weights, a, row[13], True, iteration, 13)
        verify_fisher_limit(weights, a, row[14], False, iteration, 14)

    print("Verified 100 tables and all 1,600 2x2 reference values.")


if __name__ == "__main__":
    default_data = (
        Path(__file__).resolve().parents[3]
        / "Epi-Info-Community-Edition"
        / "Epi.UnitTests"
        / "Data"
    )
    parser = argparse.ArgumentParser(description="Independently verify Desktop's 2x2 fixture.")
    parser.add_argument("--data-directory", type=Path, default=default_data)
    verify(parser.parse_args().data_directory)
