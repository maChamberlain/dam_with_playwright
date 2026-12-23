package com.example.dam;

import java.util.List;

/** Part of a folder's assets. The total counts every asset in the folder, not just these. */
record AssetPage(List<Asset> items, int total, int offset, int limit) {
}
