package com.example.dam;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import javax.jcr.Node;
import javax.jcr.NodeIterator;
import javax.jcr.RepositoryException;
import javax.jcr.Session;
import javax.jcr.Value;
import javax.jcr.query.Query;

import org.springframework.web.context.request.RequestContextHolder;

/**
 * Reads the permissions from the store, and checks them for whoever sent the request. The rules themselves are
 * in {@link PermissionRules}. Content is found through {@link DamContent#file} and {@link DamContent#folder},
 * which ask what it is for.
 */
final class Access {

	static final String MIXIN = "dam:restricted";

	private static final String PROPERTY = "dam:permissions";

	/** Every file and folder with a setting of its own. */
	static final String SETTINGS = "SELECT * FROM [" + MIXIN + "] AS node WHERE ISDESCENDANTNODE(node, '"
			+ DamContent.ROOT + "')";

	private Access() {
	}

	/** What whoever sent the request may do with a file or folder, also in the trash. */
	static Set<Permission> allowed(Node node) throws RepositoryException {
		Account account = Who.account();
		if (account != null) {
			return allowed(node, account);
		}
		// The app itself may do everything, such as at startup. A request always has an account, but if one ever
		// came through without, it may do nothing.
		return RequestContextHolder.getRequestAttributes() == null ? EnumSet.allOf(Permission.class)
				: EnumSet.noneOf(Permission.class);
	}

	static Set<Permission> allowed(Node node, Account account) throws RepositoryException {
		if (account.role() == Role.OWNER) {
			return EnumSet.allOf(Permission.class);
		}
		List<Map<String, Set<Permission>>> settings = new ArrayList<>();
		for (Node each : fromTop(node)) {
			settings.add(own(each));
		}
		return PermissionRules.allowed(account.role(), account.id(), settings);
	}

	static boolean canView(Node node) throws RepositoryException {
		return allowed(node).contains(Permission.VIEW);
	}

	/** Refuses if whoever sent the request may not do this. The path is what to call it. */
	static void require(Node node, Permission needed, String path) throws RepositoryException {
		if (!allowed(node).contains(needed)) {
			throw DamException.forbidden(switch (needed) {
				case VIEW -> "You may not view what is in \"" + path + "\"";
				case EDIT -> "You may not change \"" + path + "\"";
				case ATTACH -> "You may not change what is attached to \"" + path + "\"";
				case PROTECT -> "You may not protect or free \"" + path + "\"";
				case DELETE -> "You may not delete \"" + path + "\" for good";
			});
		}
	}

	/** Refuses if there is anything inside a folder that they may not do this with. Does not say what. */
	static void requireInside(Node folder, Permission needed, String path) throws RepositoryException {
		Account account = Who.account();
		if (account != null && account.role() == Role.OWNER || !folder.isNodeType("nt:folder")) {
			return;
		}
		NodeIterator children = folder.getNodes();
		while (children.hasNext()) {
			Node child = children.nextNode();
			if (AttachmentService.isContainer(child)) {
				continue;
			}
			if (child.isNodeType(MIXIN) && !allowed(child).contains(needed)) {
				throw DamException.forbidden(needed == Permission.DELETE
						? "You may not delete everything in \"" + path + "\" for good"
						: "You may not change everything in \"" + path + "\"");
			}
			requireInside(child, needed, path);
		}
	}

	/**
	 * The paths of everything that was opened up for whoever sent the request. Folders on the way there can be
	 * passed through, even if nothing else in them can be viewed.
	 */
	static List<String> openings(Session session) throws RepositoryException {
		List<String> paths = new ArrayList<>();
		Account account = Who.account();
		if (account == null) {
			return paths;
		}
		NodeIterator found = session.getWorkspace().getQueryManager().createQuery(SETTINGS, Query.JCR_SQL2)
				.execute().getNodes();
		while (found.hasNext()) {
			Node node = found.nextNode();
			if (own(node).getOrDefault(account.id(), Set.of()).contains(Permission.VIEW)) {
				paths.add(node.getPath());
			}
		}
		return paths;
	}

	static boolean leadsTo(Node folder, List<String> openings) throws RepositoryException {
		String prefix = folder.getPath() + "/";
		return openings.stream().anyMatch(path -> path.startsWith(prefix));
	}

	/** What is set on this file or folder itself, by account id. */
	static Map<String, Set<Permission>> own(Node node) throws RepositoryException {
		Map<String, Set<Permission>> settings = new LinkedHashMap<>();
		if (node.hasProperty(PROPERTY)) {
			for (Value value : node.getProperty(PROPERTY).getValues()) {
				String[] parts = value.getString().split(":", 2);
				settings.put(parts[0], Arrays.stream(parts[1].split(","))
						.filter(name -> !name.isEmpty())
						.map(Permission::valueOf)
						.collect(Collectors.toCollection(() -> EnumSet.noneOf(Permission.class))));
			}
		}
		return settings;
	}

	/** Sets what an account may do here and below, or with null, leaves it to the folder above. */
	static void set(Node node, String account, Set<Permission> may) throws RepositoryException {
		Map<String, Set<Permission>> settings = own(node);
		if (may == null) {
			settings.remove(account);
		}
		else {
			settings.put(account, may);
		}
		if (settings.isEmpty()) {
			if (node.isNodeType(MIXIN)) {
				node.removeMixin(MIXIN);
			}
			return;
		}
		node.addMixin(MIXIN);
		write(node, settings);
	}

	private static void write(Node node, Map<String, Set<Permission>> settings) throws RepositoryException {
		node.setProperty(PROPERTY, settings.entrySet().stream()
				.map(entry -> entry.getKey() + ":"
						+ entry.getValue().stream().map(Permission::name).collect(Collectors.joining(",")))
				.toArray(String[]::new));
	}

	/** The settings that count for something because of the folders it is in, by account id. */
	static Map<String, Set<Permission>> inherited(Node node) throws RepositoryException {
		Map<String, Set<Permission>> settings = new LinkedHashMap<>();
		List<Node> above = fromTop(node);
		for (Node each : above.subList(0, above.size() - 1)) {
			settings.putAll(own(each));
		}
		return settings;
	}

	/** Keeps the settings that counted for something with its entry in the trash. */
	static void keepInTrash(Node entry, Map<String, Set<Permission>> settings) throws RepositoryException {
		if (!settings.isEmpty()) {
			write(entry, settings);
		}
	}

	/**
	 * Makes sure that nobody may do more with something than the given settings let them, by a setting of its own
	 * where that is needed. For what comes back from the trash to a place where other settings count.
	 */
	static void limit(Node node, Map<String, Set<Permission>> settings) throws RepositoryException {
		for (Map.Entry<String, Set<Permission>> before : settings.entrySet()) {
			Set<Permission> now = allowed(node, new Account(before.getKey(), "", roleFor(node, before.getKey()), null));
			Set<Permission> both = EnumSet.copyOf(now);
			both.retainAll(PermissionRules.usable(before.getValue()));
			if (!both.equals(now)) {
				set(node, before.getKey(), both);
			}
		}
	}

	/** An owner counts as a general user here, since settings count again if they stop being one. */
	private static Role roleFor(Node node, String account) throws RepositoryException {
		String path = AccountService.ROOT + "/" + account;
		Session session = node.getSession();
		return session.nodeExists(path) && Role.AGENT.name().equals(session.getNode(path).getProperty("role").getString())
				? Role.AGENT : Role.USER;
	}

	private static List<Node> fromTop(Node node) throws RepositoryException {
		List<Node> nodes = new ArrayList<>(List.of(node));
		while (nodes.getLast().getDepth() > 0) {
			nodes.add(nodes.getLast().getParent());
		}
		return nodes.reversed();
	}
}
