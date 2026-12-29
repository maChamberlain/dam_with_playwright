package com.example.dam;

import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Decides what someone may do. Knows nothing of files or the store, so that every case can be tested. */
final class PermissionRules {

	private PermissionRules() {
	}

	/**
	 * What an account may do with something. The settings are by account id, first those of All assets, then of
	 * each folder on the way, and last its own.
	 */
	static Set<Permission> allowed(Role role, String account, List<Map<String, Set<Permission>>> settings) {
		if (role == Role.OWNER) {
			return EnumSet.allOf(Permission.class);
		}
		for (Map<String, Set<Permission>> closest : settings.reversed()) {
			if (closest.containsKey(account)) {
				return usable(closest.get(account));
			}
		}
		return EnumSet.allOf(Permission.class);
	}

	/** Nothing can be done with what cannot be viewed. */
	static Set<Permission> usable(Set<Permission> given) {
		Set<Permission> usable = EnumSet.noneOf(Permission.class);
		if (given.contains(Permission.VIEW)) {
			usable.addAll(given);
		}
		return usable;
	}
}
