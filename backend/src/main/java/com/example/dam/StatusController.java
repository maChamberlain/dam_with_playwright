package com.example.dam;

import javax.jcr.Repository;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class StatusController {

	record Status(String repository) {
	}

	private final Repository repository;

	StatusController(Repository repository) {
		this.repository = repository;
	}

	@GetMapping("/api/status")
	Status status() {
		return new Status(repository.getDescriptor(Repository.REP_NAME_DESC));
	}
}
