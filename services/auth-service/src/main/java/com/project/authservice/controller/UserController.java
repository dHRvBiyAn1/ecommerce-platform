package com.project.authservice.controller;

import com.project.authservice.generated.api.UserProfileApi;
import com.project.authservice.generated.model.ApiResponseSellerApplicationResponse;
import com.project.authservice.generated.model.ApiResponseUserProfileDto;
import com.project.authservice.generated.model.BackupCodes;
import com.project.authservice.generated.model.LoginCode;
import com.project.authservice.generated.model.LoginSession;
import com.project.authservice.generated.model.SellerApplicationRequest;
import com.project.authservice.generated.model.TwoStepSetup;
import com.project.authservice.generated.model.TwoStepSetupRequest;
import com.project.authservice.generated.model.TwoStepStatus;
import com.project.authservice.generated.model.UserUpdateRequest;
import com.project.authservice.mapper.AuthApiMapper;
import com.project.authservice.security.AuthenticatedUserValidator;
import com.project.authservice.service.LoginSessionService;
import com.project.authservice.service.SellerApplicationService;
import com.project.authservice.service.TwoStepLoginService;
import com.project.authservice.service.UserProfileService;
import com.project.authservice.util.CookieUtils;
import com.project.common.web.Responses;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class UserController implements UserProfileApi {

  private final UserProfileService userProfileService;
  private final SellerApplicationService sellerApplicationService;
  private final LoginSessionService loginSessionService;
  private final TwoStepLoginService twoStepLoginService;
  private final AuthenticatedUserValidator authenticatedUserValidator;
  private final AuthApiMapper apiMapper;

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<ApiResponseUserProfileDto> getProfile() {
    UUID userId =
        authenticatedUserValidator.requireUserId(
            SecurityContextHolder.getContext().getAuthentication());
    return ResponseEntity.ok(
        apiMapper.toApiUserProfile(Responses.success(userProfileService.getProfile(userId))));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<ApiResponseUserProfileDto> updateProfile(
      UserUpdateRequest userUpdateRequest) {
    UUID userId =
        authenticatedUserValidator.requireUserId(
            SecurityContextHolder.getContext().getAuthentication());
    var profile = userProfileService.updateOwnProfile(userId, userUpdateRequest);
    return ResponseEntity.ok(apiMapper.toApiUserProfile(Responses.success(profile)));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<ApiResponseSellerApplicationResponse> getMine() {
    UUID userId =
        authenticatedUserValidator.requireUserId(
            SecurityContextHolder.getContext().getAuthentication());
    return sellerApplicationService
        .getMine(userId)
        .map(
            response ->
                ResponseEntity.ok(apiMapper.toApiSellerApplication(Responses.success(response))))
        .orElseGet(() -> ResponseEntity.status(HttpStatus.NO_CONTENT).build());
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<ApiResponseSellerApplicationResponse> apply(
      SellerApplicationRequest sellerApplicationRequest) {
    UUID userId =
        authenticatedUserValidator.requireUserId(
            SecurityContextHolder.getContext().getAuthentication());
    var response = sellerApplicationService.apply(userId, sellerApplicationRequest);
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(apiMapper.toApiSellerApplication(Responses.created(response)));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<List<LoginSession>> listMySessions() {
    return ResponseEntity.ok(
        loginSessionService.list(currentUserId(), CookieUtils.currentRefreshToken()));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<Void> endMyOtherSessions() {
    loginSessionService.endOthers(currentUserId(), CookieUtils.currentRefreshToken());
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<Void> endMySession(UUID sessionId) {
    loginSessionService.end(currentUserId(), sessionId);
    return ResponseEntity.noContent().build();
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<TwoStepStatus> getTwoStepLogin() {
    return ResponseEntity.ok(twoStepLoginService.status(currentUserId()));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<TwoStepSetup> setUpTwoStepLogin(TwoStepSetupRequest request) {
    return ResponseEntity.ok(twoStepLoginService.setUp(currentUserId(), request.getPassword()));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<BackupCodes> enableTwoStepLogin(LoginCode request) {
    return ResponseEntity.ok(twoStepLoginService.enable(currentUserId(), request.getCode()));
  }

  @Override
  @PreAuthorize("isAuthenticated()")
  public ResponseEntity<Void> disableTwoStepLogin(LoginCode request) {
    twoStepLoginService.disable(currentUserId(), request.getCode());
    return ResponseEntity.noContent().build();
  }

  private UUID currentUserId() {
    return authenticatedUserValidator.requireUserId(
        SecurityContextHolder.getContext().getAuthentication());
  }
}
