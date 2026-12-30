package com.example.dam;

import java.io.IOException;

import javax.jcr.RepositoryException;

import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/assets")
class AssetController {

	private final AssetService assets;

	private final ProtectionService protection;

	AssetController(AssetService assets, ProtectionService protection) {
		this.assets = assets;
		this.protection = protection;
	}

	/** The files in a folder and, if recursive, in every folder inside it. */
	@GetMapping
	AssetPage list(@RequestParam(defaultValue = "/") String folder,
			@RequestParam(defaultValue = "false") boolean recursive, @RequestParam(defaultValue = "0") int offset,
			@RequestParam(defaultValue = "20") int limit) throws RepositoryException {
		return assets.list(folder, recursive, offset, limit);
	}

	/**
	 * Files in any folder whose name, title or tag contains the text, and files and folders with an
	 * attachment that has its words.
	 */
	@GetMapping("/search")
	SearchPage search(@RequestParam String q, @RequestParam(defaultValue = "0") int offset,
			@RequestParam(defaultValue = "20") int limit) throws RepositoryException {
		return assets.search(q, offset, limit);
	}

	@GetMapping("/content")
	void content(@RequestParam String path, @RequestParam(defaultValue = "false") boolean view,
			HttpServletResponse response) throws RepositoryException, IOException {
		assets.send(path, view, response);
	}

	/** Replaces a file's bytes. Its name, details and attachments stay. */
	@PutMapping("/content")
	Asset replace(@RequestParam String path, @RequestParam MultipartFile file)
			throws RepositoryException, IOException {
		Asset replaced = assets.replace(path, file);
		Who.log("replaced the contents of", path);
		return replaced;
	}

	@GetMapping(path = "/thumbnail", produces = MediaType.IMAGE_PNG_VALUE)
	byte[] thumbnail(@RequestParam String path) throws RepositoryException, IOException {
		return assets.thumbnail(path);
	}

	@DeleteMapping
	Trashed delete(@RequestParam String path) throws RepositoryException {
		String id = assets.delete(path);
		Who.log("moved to the trash", path);
		return new Trashed(id);
	}

	/** Renames a file, moves it, or both. */
	@PostMapping("/move")
	Asset move(@RequestParam String path, @RequestBody Destination destination) throws RepositoryException {
		Asset moved = assets.move(path, destination);
		Who.log("moved", path + " to " + moved.path());
		return moved;
	}

	/** Protects a file from every change, or frees it. */
	@PutMapping("/protection")
	Asset protect(@RequestParam String path, @RequestBody Protection wanted) throws RepositoryException {
		protection.protectFile(path, wanted.wanted());
		Who.log(wanted.wanted() ? "protected" : "freed", path);
		return assets.get(path);
	}

	/** Replaces all of a file's metadata. */
	@PutMapping("/metadata")
	Asset describe(@RequestParam String path, @RequestBody Metadata metadata) throws RepositoryException {
		Asset described = assets.describe(path, metadata);
		Who.log("changed the details of", path);
		return described;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Asset upload(@RequestParam String folder, @RequestParam MultipartFile file)
			throws RepositoryException, IOException {
		Asset uploaded = assets.upload(folder, file);
		Who.log("uploaded", uploaded.path());
		return uploaded;
	}
}
