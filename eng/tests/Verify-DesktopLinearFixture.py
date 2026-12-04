import argparse
import csv
import math
from decimal import Decimal
from fractions import Fraction
from pathlib import Path


def regularized_beta(x, a, b):
    if not (0 <= x <= 1 and a > 0 and b > 0):
        raise ValueError("Invalid incomplete beta parameters")
    if x == 0:
        return 0.0
    if x == 1:
        return 1.0
    if x > 0.95:
        return 1 - regularized_beta(1 - x, b, a)

    # DLMF 8.17.8 gives this positive-term expansion of the incomplete beta.
    term = 1.0
    terms = [term]
    running_sum = term
    for k in range(1, 10001):
        term *= x * (a + b + k - 1) / (a + k)
        terms.append(term)
        running_sum += term
        if term <= 1e-16 * running_sum:
            break
    else:
        raise ValueError("Incomplete beta series did not converge")
    scale = math.exp(
        a * math.log(x)
        + b * math.log1p(-x)
        + math.lgamma(a + b)
        - math.lgamma(a)
        - math.lgamma(b)
    )
    return scale * math.fsum(terms) / a


def f_survival(statistic, numerator_df, denominator_df):
    if statistic < 0 or numerator_df <= 0 or denominator_df <= 0:
        raise ValueError("Invalid F-distribution parameters")
    x = denominator_df / (denominator_df + numerator_df * statistic)
    return regularized_beta(x, denominator_df / 2, numerator_df / 2)


def t_critical_95(degrees):
    low, high = 0.0, 10.0
    if f_survival(high * high, 1, degrees) >= 0.05:
        raise ValueError("Could not bracket the 95% t critical value")
    for _ in range(80):
        midpoint = (low + high) / 2
        if f_survival(midpoint * midpoint, 1, degrees) > 0.05:
            low = midpoint
        else:
            high = midpoint
    return (low + high) / 2


def solve_and_invert(matrix, vector):
    size = len(vector)
    augmented = [
        row + [Fraction(int(i == j)) for j in range(size)] + [vector[i]]
        for i, row in enumerate(matrix)
    ]
    for i in range(size):
        pivot = next((j for j in range(i, size) if augmented[j][i]), None)
        if pivot is None:
            raise ValueError("Singular regression design matrix")
        augmented[i], augmented[pivot] = augmented[pivot], augmented[i]
        divisor = augmented[i][i]
        augmented[i] = [value / divisor for value in augmented[i]]
        for j in range(size):
            if j != i:
                factor = augmented[j][i]
                augmented[j] = [a - factor * b for a, b in zip(augmented[j], augmented[i])]
    return [row[-1] for row in augmented], [augmented[i][size + i] for i in range(size)]


def verify_value(actual, text, iteration, column, squared=False):
    value = Decimal(text)
    expected = Fraction(value)
    half_unit = Fraction(10) ** value.as_tuple().exponent / 2
    low, high = expected - half_unit, expected + half_unit
    if squared:
        matches = high >= 0 and max(Fraction(0), low) ** 2 <= actual <= high**2
    else:
        matches = low <= actual <= high
    if not matches:
        raise ValueError(f"Iteration {iteration}, column {column + 1}: fixture value {text} does not match")


def verify_float(actual, text, iteration, column):
    value = Decimal(text)
    unit = float(Fraction(10) ** value.as_tuple().exponent)
    error = abs(actual - float(value))
    if not math.isfinite(error) or error > 0.51 * unit:
        raise ValueError(f"Iteration {iteration}, column {column + 1}: fixture value {text} does not match")


def verify(data_directory):
    inputs = {}
    with (data_directory / "LinearRegressionTestData.csv").open(newline="", encoding="utf-8") as fixture:
        rows = csv.reader(fixture)
        if next(rows, None) != ["ITERATION", "ID", "DEPVAR", "INDEPVAR1", "INDEPVAR2", "INDEPVAR3"]:
            raise ValueError("Unexpected linear-regression input header")
        for line, row in enumerate(rows, 2):
            if len(row) != 6:
                raise ValueError(f"Input row {line}: expected 6 columns")
            inputs.setdefault(int(row[0]), []).append([Fraction(value) for value in row[2:]])

    with (data_directory / "LinearRegressionResults.csv").open(newline="", encoding="utf-8") as fixture:
        expected = list(csv.reader(fixture))
    if len(expected) != 100 or set(inputs) != set(range(100)):
        raise ValueError("Expected 100 input datasets and 100 reference rows")

    critical = t_critical_95(96)
    for iteration, row in enumerate(expected):
        if len(row) == 37 and row[-1] == "":
            row.pop()
        if len(row) != 36 or int(row[0]) != iteration:
            raise ValueError(f"Unexpected reference row for iteration {iteration}")
        data = inputs[iteration]
        if len(data) != 100:
            raise ValueError(f"Iteration {iteration}: expected 100 input observations")

        design = [[Fraction(1), *observation[1:]] for observation in data]
        response = [observation[0] for observation in data]
        size = 4
        degrees = len(data) - size
        cross = [[sum(x[i] * x[j] for x in design) for j in range(size)] for i in range(size)]
        target = [sum(x[i] * y for x, y in zip(design, response)) for i in range(size)]
        coefficients, inverse_diagonal = solve_and_invert(cross, target)
        residual_ss = sum(y * y for y in response) - sum(a * b for a, b in zip(coefficients, target))
        total_ss = sum(y * y for y in response) - sum(response) ** 2 / len(response)
        if residual_ss <= 0 or total_ss <= 0:
            raise ValueError(f"Iteration {iteration}: nonpositive residual or total sum of squares")
        regression_ss = total_ss - residual_ss
        residual_ms = residual_ss / degrees

        checks = (
            [(1 + 4 * i, coefficients[i], False) for i in range(size)]
            + [(4 + 4 * i, residual_ms * inverse_diagonal[i], True) for i in range(size)]
            + [(17 + 2 * i, coefficients[i] ** 2 / (residual_ms * inverse_diagonal[i]), False) for i in range(size)]
            + [
                (25, Fraction(3), False),
                (26, regression_ss, False),
                (27, regression_ss / 3, False),
                (28, (regression_ss / 3) / residual_ms, False),
                (30, Fraction(degrees), False),
                (31, residual_ss, False),
                (32, residual_ms, False),
                (33, Fraction(len(data) - 1), False),
                (34, total_ss, False),
                (35, regression_ss / total_ss, False),
            ]
        )
        for column, actual, squared in checks:
            verify_value(actual, row[column], iteration, column, squared)

        for i in range(size):
            coefficient = float(coefficients[i])
            variance = float(residual_ms * inverse_diagonal[i])
            standard_error = math.sqrt(variance)
            verify_float(coefficient - critical * standard_error, row[2 + 4 * i], iteration, 2 + 4 * i)
            verify_float(coefficient + critical * standard_error, row[3 + 4 * i], iteration, 3 + 4 * i)
            verify_float(f_survival(coefficient**2 / variance, 1, degrees), row[18 + 2 * i], iteration, 18 + 2 * i)
        verify_float(
            f_survival(float((regression_ss / 3) / residual_ms), 3, degrees), row[29], iteration, 29
        )

    print("Verified 100 linear-regression datasets and all 3,500 reference values.")


if __name__ == "__main__":
    default_data = (
        Path(__file__).resolve().parents[3]
        / "Epi-Info-Community-Edition"
        / "Epi.UnitTests"
        / "Data"
    )
    parser = argparse.ArgumentParser(description="Independently verify Desktop's linear-regression fixture.")
    parser.add_argument("--data-directory", type=Path, default=default_data)
    verify(parser.parse_args().data_directory)
