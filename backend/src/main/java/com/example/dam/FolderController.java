package com.example.dam;

import java.util.List;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/folders")
class FolderController {

	record NewFolder(String parent, String name) {
	}

	private final FolderService folders;

	FolderController(FolderService folders) {
		this.folders = folders;
	}

	@GetMapping
	List<Folder> list(@RequestParam(required = false) String parent) throws RepositoryException {
		return folders.list(parent == null ? "/" : parent);
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@RequestParam String path, @RequestParam(defaultValue = "false") boolean recursive)
			throws RepositoryException {
		folders.delete(path, recursive);
	}

	/** Renames a folder, moves it, or both. */
	@PostMapping("/move")
	Folder move(@RequestParam String path, @RequestBody Destination destination) throws RepositoryException {
		return folders.move(path, destination);
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Folder create(@RequestBody NewFolder request) throws RepositoryException {
		return folders.create(request.parent(), request.name());
	}
}
