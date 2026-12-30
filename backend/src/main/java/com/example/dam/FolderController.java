package com.example.dam;

import java.util.List;
import java.util.Set;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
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

	/** What has to be freed before a folder can change, or null, and what whoever asks may do with it. */
	record State(String protectedBy, Set<Permission> may) {
	}

	private final FolderService folders;

	private final ProtectionService protection;

	FolderController(FolderService folders, ProtectionService protection) {
		this.folders = folders;
		this.protection = protection;
	}

	@GetMapping
	List<Folder> list(@RequestParam(required = false) String parent) throws RepositoryException {
		return folders.list(parent == null ? "/" : parent);
	}

	@DeleteMapping
	Trashed delete(@RequestParam String path, @RequestParam(defaultValue = "false") boolean recursive)
			throws RepositoryException {
		String id = folders.delete(path, recursive);
		Who.log("moved to the trash", path);
		return new Trashed(id);
	}

	@GetMapping("/protection")
	State protection(@RequestParam String path) throws RepositoryException {
		Folder folder = protection.ofFolder(path);
		return new State(folder.protectedBy(), folder.may());
	}

	/** Protects a folder and everything in it from every change, or frees it. */
	@PutMapping("/protection")
	Folder protect(@RequestParam String path, @RequestBody Protection wanted) throws RepositoryException {
		Folder folder = protection.protectFolder(path, wanted.wanted());
		Who.log(wanted.wanted() ? "protected" : "freed", path);
		return folder;
	}

	/** Renames a folder, moves it, or both. */
	@PostMapping("/move")
	Folder move(@RequestParam String path, @RequestBody Destination destination) throws RepositoryException {
		Folder moved = folders.move(path, destination);
		Who.log("moved", path + " to " + moved.path());
		return moved;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Folder create(@RequestBody NewFolder request) throws RepositoryException {
		Folder created = folders.create(request.parent(), request.name());
		Who.log("created the folder", created.path());
		return created;
	}
}
