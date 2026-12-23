package com.example.dam;

import org.springframework.http.HttpStatus;

/** A folder request the client can correct. */
class FolderException extends RuntimeException {

	final HttpStatus status;

	private FolderException(HttpStatus status, String message) {
		super(message);
		this.status = status;
	}

	static FolderException invalid(String message) {
		return new FolderException(HttpStatus.BAD_REQUEST, message);
	}

	static FolderException notFound() {
		return new FolderException(HttpStatus.NOT_FOUND, "Folder not found");
	}

	static FolderException duplicate() {
		return new FolderException(HttpStatus.CONFLICT, "A folder with that name already exists");
	}
}
