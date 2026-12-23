package com.example.dam;

import javax.jcr.Repository;

import org.apache.jackrabbit.api.JackrabbitRepository;
import org.apache.jackrabbit.oak.Oak;
import org.apache.jackrabbit.oak.jcr.Jcr;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class RepositoryConfig {

	/** In-memory for now: content is lost on restart. */
	@Bean(destroyMethod = "")
	Repository repository() {
		return new Jcr(new Oak()).createRepository();
	}

	@Bean
	AutoCloseable repositoryShutdown(Repository repository) {
		return () -> ((JackrabbitRepository) repository).shutdown();
	}
}
