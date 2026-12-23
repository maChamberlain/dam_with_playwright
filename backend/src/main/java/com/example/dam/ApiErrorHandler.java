package com.example.dam;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.util.unit.DataSize;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@RestControllerAdvice
class ApiErrorHandler {

	private final DataSize limit;

	ApiErrorHandler(@Value("${spring.servlet.multipart.max-file-size}") DataSize limit) {
		this.limit = limit;
	}

	@ExceptionHandler
	ProblemDetail handle(DamException exception) {
		return ProblemDetail.forStatusAndDetail(exception.status, exception.getMessage());
	}

	@ExceptionHandler
	ProblemDetail handle(MaxUploadSizeExceededException exception) {
		String readable = limit.toMegabytes() > 0 ? limit.toMegabytes() + " MB" : limit.toKilobytes() + " KB";
		return ProblemDetail.forStatusAndDetail(HttpStatus.CONTENT_TOO_LARGE,
				"The file is larger than the upload limit of " + readable);
	}
}
