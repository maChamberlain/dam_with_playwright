package com.example.dam;

import java.util.List;

import javax.jcr.RepositoryException;

import com.fasterxml.jackson.annotation.JsonInclude;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Everyone who can sign in. For owners only, see SecurityConfig. */
@RestController
@RequestMapping("/api/accounts")
class AccountController {

	record NewAccount(String name, String password, Role role) {
	}

	/** The key is only there for an agent, and never shown again. */
	record Added(String id, String name, Role role, @JsonInclude(JsonInclude.Include.NON_NULL) Boolean hasKey,
			@JsonInclude(JsonInclude.Include.NON_NULL) String key) {

		static Added of(Account account, String key) {
			return new Added(account.id(), account.name(), account.role(), account.hasKey(), key);
		}
	}

	record NewRole(Role role) {
	}

	record NewPassword(String password) {
	}

	private final AccountService accounts;

	AccountController(AccountService accounts) {
		this.accounts = accounts;
	}

	@GetMapping
	List<Account> list() throws RepositoryException {
		return accounts.list();
	}

	/** A general user, unless another role is given. An agent gets a key instead of a password. */
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Added add(@RequestBody NewAccount wanted) throws RepositoryException {
		Added added;
		if (wanted.role() == Role.AGENT) {
			if (wanted.password() != null) {
				throw DamException.invalid("An agent has a key and no password");
			}
			added = withKey(accounts.addAgent(wanted.name()));
		}
		else {
			added = Added.of(accounts.add(wanted.name(), wanted.password(), wanted.role()), null);
		}
		Who.log("added the account", added.name());
		return added;
	}

	private static Added withKey(AccountService.NewKey agent) {
		return Added.of(agent.account(), agent.key());
	}

	/** Gives an agent another key. The one it had stops working. */
	@PostMapping("/{id}/key")
	Added renewKey(@PathVariable String id) throws RepositoryException {
		Added renewed = withKey(accounts.renewKey(id));
		Who.log("made a new key for", renewed.name());
		return renewed;
	}

	@DeleteMapping("/{id}/key")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void cancelKey(@PathVariable String id) throws RepositoryException {
		Who.log("cancelled the key of", accounts.cancelKey(id).name());
	}

	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void remove(@PathVariable String id) throws RepositoryException {
		Who.log("removed the account", accounts.remove(id).name());
	}

	@PutMapping("/{id}/role")
	Account setRole(@PathVariable String id, @RequestBody NewRole wanted) throws RepositoryException {
		Account changed = accounts.setRole(id, wanted.role());
		Who.log(changed.role() == Role.OWNER ? "made an owner of" : "made a general user of", changed.name());
		return changed;
	}

	@PutMapping("/{id}/password")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void setPassword(@PathVariable String id, @RequestBody NewPassword wanted, @AuthenticationPrincipal Account by)
			throws RepositoryException {
		Who.log("set a new password for", accounts.setPassword(id, wanted.password(), by).name());
	}
}
