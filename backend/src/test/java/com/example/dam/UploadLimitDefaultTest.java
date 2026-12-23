package com.example.dam;

import jakarta.servlet.MultipartConfigElement;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.util.unit.DataSize;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
class UploadLimitDefaultTest {

	@Autowired
	MultipartConfigElement multipart;

	@Test
	void allowsFilesUpTo100Megabytes() {
		assertThat(multipart.getMaxFileSize()).isEqualTo(DataSize.ofMegabytes(100).toBytes());
		assertThat(multipart.getMaxRequestSize()).isGreaterThan(multipart.getMaxFileSize());
	}
}
