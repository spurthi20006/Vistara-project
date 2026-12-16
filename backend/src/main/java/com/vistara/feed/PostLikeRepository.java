package com.vistara.feed;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface PostLikeRepository extends JpaRepository<PostLike, PostLike.PostLikeId> {

    List<PostLike> findAllByIdPostIdIn(Collection<UUID> postIds);

    long countByIdPostId(UUID postId);

    boolean existsByIdPostIdAndIdUserId(UUID postId, UUID userId);
}
