package com.example.dam;

import java.util.List;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/trash")
class TrashController {

	private final TrashService trash;

	TrashController(TrashService trash) {
		this.trash = trash;
	}

	@GetMapping
	List<TrashItem> list() throws RepositoryException {
		return trash.list();
	}

	/** What is in a deleted folder, or in a folder in it, whose path is where it was. */
	@GetMapping("/{id}/contents")
	List<TrashContent> contents(@PathVariable String id, @RequestParam(required = false) String path)
			throws RepositoryException {
		return trash.contents(id, path);
	}

	/** Puts a file or folder back where it was, or only what was at this path in a deleted folder. */
	@PostMapping("/{id}/restore")
	Restored restore(@PathVariable String id, @RequestParam(required = false) String path)
			throws RepositoryException {
		Restored restored = trash.restore(id, path);
		Who.log("restored", restored.path());
		return restored;
	}

	/** Deletes one file or folder for good. */
	@DeleteMapping("/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void delete(@PathVariable String id) throws RepositoryException {
		Who.log("deleted for good", trash.delete(id));
	}

	/** Deletes everything in the trash for good. */
	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void empty() throws RepositoryException {
		trash.empty();
		Who.log("emptied", "the trash");
	}
}
