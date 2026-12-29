package com.example.dam;

import javax.jcr.RepositoryException;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Signing in and out, and everyone's own password. */
@RestController
class SessionController {

	/** Without an account, nobody is signed in. If it is not set up, there is no account at all yet. */
	record CurrentSession(boolean setUp, Account account) {
	}

	record Credentials(String name, String password) {
	}

	record NewPassword(String current, String password) {
	}

	private final AccountService accounts;

	SessionController(AccountService accounts) {
		this.accounts = accounts;
	}

	@GetMapping("/api/session")
	CurrentSession session(@AuthenticationPrincipal Object principal) throws RepositoryException {
		return principal instanceof Account account ? new CurrentSession(true, account)
				: new CurrentSession(accounts.isSetUp(), null);
	}

	/** Makes the first owner and signs them in. */
	@PostMapping("/api/setup")
	@ResponseStatus(HttpStatus.CREATED)
	CurrentSession setUp(@RequestBody Credentials credentials, HttpServletRequest request) throws RepositoryException {
		return begin(request, accounts.createFirst(credentials.name(), credentials.password()));
	}

	@PostMapping("/api/session")
	CurrentSession signIn(@RequestBody Credentials credentials, HttpServletRequest request) throws RepositoryException {
		return begin(request, accounts.signIn(credentials.name(), credentials.password()));
	}

	private static CurrentSession begin(HttpServletRequest request, SignedIn signedIn) {
		SessionFilter.begin(request, signedIn);
		return new CurrentSession(true, signedIn.account());
	}

	@DeleteMapping("/api/session")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void signOut(HttpServletRequest request) {
		SessionFilter.end(request);
	}

	/** Every other session of this account ends. */
	@PutMapping("/api/session/password")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void changePassword(@RequestBody NewPassword wanted, @AuthenticationPrincipal Account account,
			HttpServletRequest request) throws RepositoryException {
		SessionFilter.begin(request, accounts.changeOwnPassword(account, wanted.current(), wanted.password()));
		Who.log("changed the password of", account.name());
	}
}
