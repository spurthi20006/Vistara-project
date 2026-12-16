package com.vistara.feed;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface PostBranchTargetRepository extends JpaRepository<PostBranchTarget, PostBranchTarget.PostBranchTargetId> {

    List<PostBranchTarget> findAllByIdPostId(UUID postId);

    List<PostBranchTarget> findAllByIdPostIdIn(Collection<UUID> postIds);

    void deleteAllByIdPostId(UUID postId);
}
