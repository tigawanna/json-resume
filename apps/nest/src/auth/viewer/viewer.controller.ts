import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ApiAuthResponses } from "../../shared/openapi/auth-responses.decorator.js";
import { CurrentUser } from "../helpers/auth.decorators.js";
import type { UserWithRole } from "../helpers/utils.js";
import { ViewerResponseDto } from "./viewer.dto.js";

@ApiTags("auth")
@ApiBearerAuth()
@ApiAuthResponses({ forbiddenDescription: "Account banned" })
@Controller("viewer")
export class ViewerController {
  @Get()
  @ApiOperation({ summary: "Read the caller's provider-neutral identity" })
  @ApiOkResponse({ type: ViewerResponseDto })
  viewer(@CurrentUser() current: UserWithRole) {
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
    };
  }
}
