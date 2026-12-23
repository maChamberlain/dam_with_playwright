package com.example.dam;

import java.io.IOException;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/assets")
class AssetController {

	private final AssetService assets;

	AssetController(AssetService assets) {
		this.assets = assets;
	}

	@PostMapping
	@ResponseStatus(HttpStatus.CREATED)
	Asset upload(@RequestParam String folder, @RequestParam MultipartFile file)
			throws RepositoryException, IOException {
		return assets.upload(folder, file);
	}
}
