package com.vistara.hackathon;

import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class HackathonTeamLifecycleScheduler {

    private final HackathonTeamService teamService;

    @Scheduled(fixedDelayString = "${vistara.hackathons.expiration-scan-ms:60000}")
    public void expireOpenTeamPosts() {
        teamService.expireDueTeamPosts();
    }
}
