import { Controller, Get } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from "@nestjs/swagger";
import { ApiAuthResponses } from "../../shared/openapi/auth-responses.decorator.js";
import { CurrentSession, CurrentUser } from "../helpers/auth.decorators.js";
import type { AuthSession, UserWithRole } from "../helpers/utils.js";
import { ViewerResponseDto } from "./viewer.dto.js";

@ApiTags("auth")
@ApiCookieAuth()
@ApiBearerAuth()
@ApiAuthResponses({ forbiddenDescription: "Account banned" })
@Controller("viewer")
export class ViewerController {
  @Get()
  @ApiOperation({ summary: "Read the caller's provider-neutral identity" })
  @ApiOkResponse({ type: ViewerResponseDto })
  viewer(
    @CurrentUser() current: UserWithRole,
    @CurrentSession() session?: AuthSession,
  ) {
    return {
      user: {
        id: current.id,
        name: current.name,
        email: current.email,
        emailVerified: current.emailVerified,
        image: current.image,
        role: current.role,
        banned: current.banned,
        banReason: current.banReason,
        banExpires: current.banExpires,
        createdAt: current.createdAt,
        updatedAt: current.updatedAt,
      },
      session: session
        ? {
            id: session.session.id,
            userId: session.session.userId,
            expiresAt: session.session.expiresAt,
            createdAt: session.session.createdAt,
            updatedAt: session.session.updatedAt,
            ipAddress: session.session.ipAddress,
            userAgent: session.session.userAgent,
            impersonatedBy: session.session.impersonatedBy,
            activeOrganizationId: session.session.activeOrganizationId,
          }
        : null,
    };
  }
}
