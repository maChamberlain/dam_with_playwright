package com.example.dam;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

import static com.example.dam.Permission.ATTACH;
import static com.example.dam.Permission.DELETE;
import static com.example.dam.Permission.EDIT;
import static com.example.dam.Permission.PROTECT;
import static com.example.dam.Permission.VIEW;
import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.params.provider.Arguments.arguments;

/** What the rules answer. That every request asks them is tested in e2e/tests/api/permissions.spec.ts. */
class PermissionRulesTest {

	private static final Set<Permission> ALL = EnumSet.allOf(Permission.class);

	private static final Set<Permission> NONE = Set.of();

	/** Nothing is set here for anyone. */
	private static final Map<String, Set<Permission>> UNSET = Map.of();

	private static Map<String, Set<Permission>> dana(Permission... may) {
		return Map.of("dana", Set.copyOf(Arrays.asList(may)));
	}

	private static Map<String, Set<Permission>> sam(Permission... may) {
		return Map.of("sam", Set.copyOf(Arrays.asList(may)));
	}

	/** The settings go from All assets down to the file. */
	static Stream<Arguments> settings() {
		return Stream.of(
				arguments("nothing set at all", List.of(), ALL),
				arguments("nothing set on the way", List.of(UNSET, UNSET, UNSET), ALL),
				arguments("only someone else is limited", List.of(sam(), sam(VIEW)), ALL),
				arguments("set at the top", List.of(dana(VIEW), UNSET, UNSET), Set.of(VIEW)),
				arguments("set in the middle", List.of(UNSET, dana(VIEW, EDIT), UNSET), Set.of(VIEW, EDIT)),
				arguments("set on the file", List.of(UNSET, UNSET, dana(VIEW)), Set.of(VIEW)),
				arguments("closer gives less", List.of(dana(VIEW, EDIT, DELETE), dana(VIEW)), Set.of(VIEW)),
				arguments("closer gives more", List.of(dana(VIEW), dana(VIEW, EDIT)), Set.of(VIEW, EDIT)),
				arguments("closer replaces, and does not add", List.of(dana(VIEW, EDIT), dana(VIEW, ATTACH)),
						Set.of(VIEW, ATTACH)),
				arguments("closer gives nothing", List.of(dana(VIEW, EDIT), dana()), NONE),
				arguments("opened again below", List.of(dana(), UNSET, dana(VIEW)), Set.of(VIEW)),
				arguments("the closest of three", List.of(dana(VIEW), dana(), dana(VIEW, PROTECT)), Set.of(VIEW, PROTECT)),
				arguments("closer for someone else changes nothing", List.of(dana(VIEW), sam(VIEW, EDIT)), Set.of(VIEW)),
				arguments("without view the rest is worth nothing", List.of(dana(EDIT, DELETE)), NONE));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("settings")
	void theClosestSettingCountsForAGeneralUser(String name, List<Map<String, Set<Permission>>> settings,
			Set<Permission> expected) {
		assertThat(PermissionRules.allowed(Role.USER, "dana", settings)).isEqualTo(expected);
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("settings")
	void anOwnerCanAlwaysDoEverything(String name, List<Map<String, Set<Permission>>> settings,
			Set<Permission> ignored) {
		assertThat(PermissionRules.allowed(Role.OWNER, "dana", settings)).isEqualTo(ALL);
	}

	/** As for a general user, but it starts with nothing, and some things are never possible. */
	@ParameterizedTest(name = "{0}")
	@MethodSource("settings")
	void anAgentStartsWithNothingAndNeverProtectsOrDeletesForGood(String name,
			List<Map<String, Set<Permission>>> settings, Set<Permission> forAUser) {
		boolean anythingSet = settings.stream().anyMatch(each -> each.containsKey("dana"));
		Set<Permission> expected = EnumSet.noneOf(Permission.class);
		if (anythingSet) {
			expected.addAll(forAUser);
			expected.removeAll(Set.of(PROTECT, DELETE));
		}
		assertThat(PermissionRules.allowed(Role.AGENT, "dana", settings)).isEqualTo(expected);
	}

	/** Every set of permissions, above every other one. */
	@Test
	void whatIsAboveNeverMattersOnceSomethingCloserIsSet() {
		for (int above = 0; above < 32; above++) {
			for (int closest = 0; closest < 32; closest++) {
				Set<Permission> expected = setOf(closest).contains(VIEW) ? setOf(closest) : NONE;
				assertThat(PermissionRules.allowed(Role.USER, "dana",
						List.of(Map.of("dana", setOf(above)), Map.of("dana", setOf(closest))))).isEqualTo(expected);
			}
		}
	}

	private static Set<Permission> setOf(int bits) {
		Set<Permission> set = EnumSet.noneOf(Permission.class);
		for (Permission each : Permission.values()) {
			if ((bits & 1 << each.ordinal()) != 0) {
				set.add(each);
			}
		}
		return set;
	}
}
