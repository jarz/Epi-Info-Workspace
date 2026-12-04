import csv
import importlib.util
import math
import shutil
import sys
import tempfile
import unittest
from fractions import Fraction
from pathlib import Path


sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
DATA = HERE.parents[2] / "Epi-Info-Community-Edition" / "Epi.UnitTests" / "Data"


def load(name):
    spec = importlib.util.spec_from_file_location(name, HERE / f"Verify-Desktop{name}Fixture.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


binomial = load("Binomial")
linear = load("Linear")
two_by_two = load("TwoByTwo")


class FixtureVerifierTests(unittest.TestCase):
    def test_binomial_confidence_boundaries(self):
        binomial.verify_confidence_limits(10, 0, 0, 3, 1)
        binomial.verify_confidence_limits(10, 10, 7, 10, 1)
        with self.assertRaisesRegex(ValueError, "boundary"):
            binomial.verify_confidence_limits(10, 0, 1, 3, 1)
        with self.assertRaisesRegex(ValueError, "rounded upper"):
            binomial.verify_confidence_limits(10, 0, 0, 4, 1)

    def test_linear_rational_solver_and_square_root_comparison(self):
        matrix = [[Fraction(2), Fraction(1)], [Fraction(1), Fraction(2)]]
        coefficients, diagonal = linear.solve_and_invert(matrix, [Fraction(1), Fraction(0)])
        self.assertEqual([Fraction(2, 3), Fraction(-1, 3)], coefficients)
        self.assertEqual([Fraction(2, 3), Fraction(2, 3)], diagonal)
        linear.verify_value(Fraction(4), "2.0", 0, 4, squared=True)
        with self.assertRaisesRegex(ValueError, "column 5"):
            linear.verify_value(Fraction(4), "2.1", 0, 4, squared=True)
        with self.assertRaisesRegex(ValueError, "Singular"):
            linear.solve_and_invert([[Fraction(0)]], [Fraction(1)])

    def test_linear_f_distribution_and_critical_value(self):
        for value in (0.001, 0.1, 1.0, 4.0, 100.0):
            with self.subTest(value=value):
                self.assertAlmostEqual(1 / (1 + value), linear.f_survival(value, 2, 2), places=13)
                self.assertAlmostEqual(
                    1 - 2 * math.atan(math.sqrt(value)) / math.pi,
                    linear.f_survival(value, 1, 1),
                    places=13,
                )
        self.assertAlmostEqual(1.9849843115, linear.t_critical_95(96), places=9)
        with self.assertRaisesRegex(ValueError, "Invalid"):
            linear.f_survival(-1, 1, 96)

    def test_corrupted_linear_probabilities_and_limits_are_rejected(self):
        with (DATA / "LinearRegressionResults.csv").open(newline="", encoding="utf-8") as fixture:
            original = list(csv.reader(fixture))
        with tempfile.TemporaryDirectory(prefix="epiinfo-fixture-test-") as directory:
            temp = Path(directory)
            shutil.copyfile(DATA / "LinearRegressionTestData.csv", temp / "LinearRegressionTestData.csv")
            for column in (2, 3, 18, 29):
                with self.subTest(column=column + 1):
                    rows = [row.copy() for row in original]
                    rows[0][column] = "9.999"
                    with (temp / "LinearRegressionResults.csv").open("w", newline="", encoding="utf-8") as fixture:
                        csv.writer(fixture).writerows(rows)
                    with self.assertRaisesRegex(ValueError, f"Iteration 0, column {column + 1}"):
                        linear.verify(temp)

    def test_fisher_confidence_boundaries(self):
        lower_weights = [(0, 39), (1, 1)]
        upper_weights = [(0, 1), (1, 39)]
        self.assertEqual(0, two_by_two.conditional_tail_comparison(lower_weights, 1, Fraction(1), False))
        two_by_two.verify_fisher_limit(lower_weights, 1, "1", True, 0, 13)
        two_by_two.verify_fisher_limit(upper_weights, 0, "1", False, 0, 14)
        with self.assertRaisesRegex(ValueError, "incorrect Fisher limit"):
            two_by_two.verify_fisher_limit(lower_weights, 1, "1.000000002", True, 0, 13)
        with self.assertRaisesRegex(ValueError, "incorrect Fisher limit"):
            two_by_two.verify_fisher_limit(upper_weights, 0, "0.999999998", False, 0, 14)

    def test_corrupted_two_by_two_fixture_is_rejected(self):
        with (DATA / "TwoBy2Stats.csv").open(newline="", encoding="utf-8") as fixture:
            original = list(csv.reader(fixture))
        with tempfile.TemporaryDirectory(prefix="epiinfo-fixture-test-") as directory:
            temp = Path(directory)
            shutil.copyfile(DATA / "LogisticTestData.csv", temp / "LogisticTestData.csv")
            for column in (1, 2, 8, 10, 13, 14, 16):
                with self.subTest(column=column + 1):
                    rows = [row.copy() for row in original]
                    rows[0][column] = "9.999"
                    with (temp / "TwoBy2Stats.csv").open("w", newline="", encoding="utf-8") as fixture:
                        csv.writer(fixture).writerows(rows)
                    with self.assertRaisesRegex(ValueError, f"Iteration 0, column {column + 1}"):
                        two_by_two.verify(temp)


if __name__ == "__main__":
    unittest.main()
