package com.example.dam;

import java.util.List;
import java.util.Set;

import javax.jcr.RepositoryException;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** What everyone may do with a file or folder. For owners only, see SecurityConfig. */
@RestController
@RequestMapping("/api/permissions")
class PermissionController {

	record Wanted(Set<Permission> may) {
	}

	private final PermissionService permissions;

	PermissionController(PermissionService permissions) {
		this.permissions = permissions;
	}

	@GetMapping
	List<PermissionService.Setting> of(@RequestParam String path) throws RepositoryException {
		return permissions.of(path);
	}

	@PutMapping
	PermissionService.Setting set(@RequestParam String path, @RequestParam String account, @RequestBody Wanted wanted)
			throws RepositoryException {
		PermissionService.Setting setting = permissions.set(path, account, wanted.may());
		Who.log("let " + setting.account().name() + " do " + setting.may() + " with", path);
		return setting;
	}

	@DeleteMapping
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void remove(@RequestParam String path, @RequestParam String account) throws RepositoryException {
		Who.log("removed the setting for " + permissions.remove(path, account).name() + " on", path);
	}
}
