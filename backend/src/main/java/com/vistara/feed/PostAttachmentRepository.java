package com.vistara.feed;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface PostAttachmentRepository extends JpaRepository<PostAttachment, UUID> {

    List<PostAttachment> findAllByPostIdOrderByCreatedAtAsc(UUID postId);

    List<PostAttachment> findAllByPostIdInOrderByCreatedAtAsc(Collection<UUID> postIds);

    void deleteAllByPostId(UUID postId);
}
