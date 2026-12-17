package com.vistara.feed;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PostRepository extends JpaRepository<Post, UUID> {

    @EntityGraph(attributePaths = {"authorUser", "community"})
    List<Post> findAllByStatusOrderByCreatedAtDesc(PostStatus status);

    @EntityGraph(attributePaths = {"authorUser", "community"})
    Optional<Post> findWithDetailsByIdAndStatus(UUID id, PostStatus status);

    long countByStatus(PostStatus status);
}
