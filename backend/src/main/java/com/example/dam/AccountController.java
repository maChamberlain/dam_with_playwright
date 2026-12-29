package com.example.dam;

import java.util.List;

import javax.jcr.RepositoryException;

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

	/** A general user, unless another role is given. */
	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Account add(@RequestBody NewAccount wanted) throws RepositoryException {
		Account added = accounts.add(wanted.name(), wanted.password(), wanted.role());
		Who.log("added the account", added.name());
		return added;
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
