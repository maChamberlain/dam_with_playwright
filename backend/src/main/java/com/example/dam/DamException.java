package com.example.dam;

import org.springframework.http.HttpStatus;

/** A request the client can correct. */
class DamException extends RuntimeException {

	final HttpStatus status;

	private DamException(HttpStatus status, String message) {
		super(message);
		this.status = status;
	}

	static DamException invalid(String message) {
		return new DamException(HttpStatus.BAD_REQUEST, message);
	}

	static DamException tooLarge(String message) {
		return new DamException(HttpStatus.CONTENT_TOO_LARGE, message);
	}

	static DamException notFound() {
		return notFound("Folder not found");
	}

	static DamException notFound(String message) {
		return new DamException(HttpStatus.NOT_FOUND, message);
	}

	static DamException notEmpty() {
		return conflict("The folder is not empty");
	}

	static DamException duplicate(String message) {
		return conflict(message);
	}

	static DamException notSignedIn(String message) {
		return new DamException(HttpStatus.UNAUTHORIZED, message);
	}

	static DamException forbidden(String message) {
		return new DamException(HttpStatus.FORBIDDEN, message);
	}

	static DamException tooManyAttempts(String message) {
		return new DamException(HttpStatus.TOO_MANY_REQUESTS, message);
	}

	static DamException locked(String message) {
		return new DamException(HttpStatus.LOCKED, message);
	}

	static DamException conflict(String message) {
		return new DamException(HttpStatus.CONFLICT, message);
	}
}
