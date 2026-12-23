package com.example.dam;

import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
class ApiErrorHandler {

	@ExceptionHandler
	ProblemDetail handle(FolderException exception) {
		return ProblemDetail.forStatusAndDetail(exception.status, exception.getMessage());
	}
}
