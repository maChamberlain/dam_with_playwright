package com.example.dam;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

import javax.jcr.Node;
import javax.jcr.RepositoryException;

import org.springframework.stereotype.Service;

/** Lets owners say what everyone else may do. */
@Service
class PermissionService {

	/** What an account may do, and the path of the file or folder where that was set, or null if nowhere. */
	record Setting(Account account, Set<Permission> may, String from) {
	}

	private final DamContent content;

	private final AccountService accounts;

	PermissionService(DamContent content, AccountService accounts) {
		this.content = content;
		this.accounts = accounts;
	}

	/** What everyone may do with a file or folder, except for owners, who may do everything. */
	List<Setting> of(String path) throws RepositoryException {
		List<Account> others = accounts.list().stream().filter(account -> account.role() != Role.OWNER).toList();
		return content.inSession(session -> {
			Node node = DamContent.fileOrFolder(session, path);
			List<Setting> settings = new ArrayList<>();
			for (Account account : others) {
				settings.add(new Setting(account, Access.allowed(node, account), from(node, account.id())));
			}
			return settings;
		});
	}

	private static String from(Node node, String account) throws RepositoryException {
		for (Node each = node; each.getPath().startsWith(DamContent.ROOT); each = each.getParent()) {
			if (Access.own(each).containsKey(account)) {
				return DamContent.relativePath(each);
			}
		}
		return null;
	}

	/** Protection does not stop this, as nothing about the file itself changes. */
	Setting set(String path, String id, Set<Permission> may) throws RepositoryException {
		if (may == null) {
			throw DamException.invalid("Say what they may do. An empty list is nothing");
		}
		if (!may.isEmpty() && !may.contains(Permission.VIEW)) {
			throw DamException.invalid("Everything else is only possible together with view");
		}
		Account account = accounts.get(id);
		if (account.role() == Role.OWNER) {
			throw DamException.invalid("An owner may always do everything");
		}
		if (account.role() == Role.AGENT && !Collections.disjoint(may, PermissionRules.NOT_FOR_AGENTS)) {
			throw DamException.invalid("An agent can never protect or delete for good");
		}
		return content.inSession(session -> content.change(session, current -> {
			Node node = DamContent.fileOrFolder(current, path);
			Access.set(node, id, may);
			return new Setting(account, Access.allowed(node, account), path);
		}));
	}

	/** Leaves it to the folder above again. Returns the account. */
	Account remove(String path, String id) throws RepositoryException {
		Account account = accounts.get(id);
		return content.inSession(session -> content.change(session, current -> {
			Access.set(DamContent.fileOrFolder(current, path), id, null);
			return account;
		}));
	}
}
