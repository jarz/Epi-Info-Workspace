import argparse
import csv
import math
from pathlib import Path
from statistics import NormalDist


def solve_and_invert(matrix, vector):
    size = len(vector)
    augmented = [
        row[:] + [float(i == j) for j in range(size)] + [vector[i]]
        for i, row in enumerate(matrix)
    ]
    for i in range(size):
        pivot = max(range(i, size), key=lambda j: abs(augmented[j][i]))
        if abs(augmented[pivot][i]) < 1e-15:
            raise ValueError("Singular logistic information matrix")
        augmented[i], augmented[pivot] = augmented[pivot], augmented[i]
        divisor = augmented[i][i]
        augmented[i] = [value / divisor for value in augmented[i]]
        for j in range(size):
            if j != i:
                factor = augmented[j][i]
                augmented[j] = [a - factor * b for a, b in zip(augmented[j], augmented[i])]
    return [row[-1] for row in augmented], [augmented[i][size + i] for i in range(size)]


def fit_logistic(data):
    size = 3
    coefficients = [0.0] * size
    for _ in range(50):
        information = [[0.0] * size for _ in range(size)]
        score = [0.0] * size
        for outcome, predictors in data:
            eta = sum(a * b for a, b in zip(coefficients, predictors))
            exponent = math.exp(-abs(eta))
            probability = 1 / (1 + exponent) if eta >= 0 else exponent / (1 + exponent)
            weight = probability * (1 - probability)
            for i in range(size):
                score[i] += predictors[i] * (outcome - probability)
                for j in range(size):
                    information[i][j] += weight * predictors[i] * predictors[j]
        change, inverse_diagonal = solve_and_invert(information, score)
        if max(abs(value) for value in change) < 1e-12 and max(abs(value) for value in score) < 1e-10:
            if min(inverse_diagonal) <= 0:
                raise ValueError("Nonpositive logistic coefficient variance")
            return coefficients, [math.sqrt(value) for value in inverse_diagonal]
        coefficients = [value + delta for value, delta in zip(coefficients, change)]
    raise ValueError("Logistic fit did not converge")


def compare_values(values, row, iteration, name):
    maximum_error = 0.0
    for column, actual in enumerate(values, 2):
        difference = abs(actual - float(row[column]))
        if not math.isfinite(difference) or difference > 0.002:
            raise ValueError(f"Iteration {iteration}, variable {name}, column {column + 1}: error {difference:.12g}")
        maximum_error = max(maximum_error, difference)
    return maximum_error


def verify(data_directory):
    inputs = {}
    with (data_directory / "LogisticTestData.csv").open(newline="", encoding="utf-8") as fixture:
        rows = csv.reader(fixture)
        if next(rows, None) != ["ITERATION", "ID", "DEPVAR", "INDEPVAR1", "INDEPVAR2"]:
            raise ValueError("Unexpected logistic input header")
        for line, row in enumerate(rows, 2):
            if len(row) != 5:
                raise ValueError(f"Input row {line}: expected 5 columns")
            iteration, outcome, exposure = int(row[0]), int(row[2]), int(row[3])
            continuous = float(row[4])
            if outcome not in (0, 1) or exposure not in (0, 1) or not math.isfinite(continuous):
                raise ValueError(f"Input row {line}: invalid outcome or predictors")
            inputs.setdefault(iteration, []).append((outcome, [1.0, float(exposure), continuous / 100]))

    with (data_directory / "LogisticCoefficientResults.csv").open(newline="", encoding="utf-8") as fixture:
        coefficient_rows = list(csv.reader(fixture))
    with (data_directory / "LogisticOddsRatioResults.csv").open(newline="", encoding="utf-8") as fixture:
        odds_rows = list(csv.reader(fixture))
    if set(inputs) != set(range(100)) or len(coefficient_rows) != 300 or len(odds_rows) != 200:
        raise ValueError("Expected 100 input datasets, 300 coefficient rows and 200 odds-ratio rows")

    z = NormalDist().inv_cdf(0.975)
    maximum_error = 0.0
    for iteration in range(100):
        if len(inputs[iteration]) != 100:
            raise ValueError(f"Iteration {iteration}: expected 100 input observations")
        coefficients, errors = fit_logistic(inputs[iteration])
        coefficients[2] /= 100
        errors[2] /= 100
        for i, name in enumerate(("Intercept", "indepvar1", "indepvar2")):
            row = coefficient_rows[3 * iteration + i]
            if len(row) != 6 or int(row[0]) != iteration or row[1] != name:
                raise ValueError(f"Unexpected coefficient row for iteration {iteration}, variable {name}")
            coefficient, standard_error = coefficients[i], errors[i]
            statistic = coefficient / standard_error
            values = (
                coefficient,
                standard_error,
                statistic**2,
                math.erfc(abs(statistic) / math.sqrt(2)),
            )
            maximum_error = max(maximum_error, compare_values(values, row, iteration, name))

            if i:
                odds_name = ("indepvar1 1 vs 0", "indepvar2")[i - 1]
                row = odds_rows[2 * iteration + i - 1]
                if len(row) != 5 or int(row[0]) != iteration or row[1] != odds_name:
                    raise ValueError(f"Unexpected odds-ratio row for iteration {iteration}, variable {odds_name}")
                values = (
                    math.exp(coefficient),
                    math.exp(coefficient - z * standard_error),
                    math.exp(coefficient + z * standard_error),
                )
                maximum_error = max(maximum_error, compare_values(values, row, iteration, odds_name))

    print(f"Verified 100 logistic datasets and 1,800 reference values; maximum absolute difference {maximum_error:.12g}.")


if __name__ == "__main__":
    default_data = (
        Path(__file__).resolve().parents[3]
        / "Epi-Info-Community-Edition"
        / "Epi.UnitTests"
        / "Data"
    )
    parser = argparse.ArgumentParser(description="Independently verify Desktop's logistic-regression fixtures.")
    parser.add_argument("--data-directory", type=Path, default=default_data)
    verify(parser.parse_args().data_directory)
