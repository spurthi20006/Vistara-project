package com.vistara.feed;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PostCommentRepository extends JpaRepository<PostComment, UUID> {

    @EntityGraph(attributePaths = {"authorUser"})
    List<PostComment> findAllByPostIdOrderByCreatedAtAsc(UUID postId);

    @EntityGraph(attributePaths = {"authorUser"})
    List<PostComment> findAllByPostIdInOrderByCreatedAtAsc(Collection<UUID> postIds);

    Optional<PostComment> findByIdAndPostId(UUID id, UUID postId);
}
