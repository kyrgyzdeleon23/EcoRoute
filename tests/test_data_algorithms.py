import unittest

from data_algorithm import nearest_hub
from data_structures import Graph


class NearestHubTests(unittest.TestCase):
    def test_empty_hub_collection_raises_value_error(self):
        with self.assertRaisesRegex(ValueError, "At least one hub is required"):
            nearest_hub(0, 0, {})


class GraphTests(unittest.TestCase):
    def test_negative_edge_weight_is_rejected(self):
        graph = Graph()
        with self.assertRaisesRegex(ValueError, "non-negative"):
            graph.add_edge("A", "B", -5)
