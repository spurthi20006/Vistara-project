package com.vistara.feed;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface PostPinRepository extends JpaRepository<PostPin, UUID> {

    @EntityGraph(attributePaths = {"pinnedByUser"})
    List<PostPin> findAllByPostIdIn(Collection<UUID> postIds);

    @EntityGraph(attributePaths = {"pinnedByUser"})
    Optional<PostPin> findWithUserByPostId(UUID postId);
}
