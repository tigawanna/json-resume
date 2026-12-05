import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiTags } from "@nestjs/swagger";
import { CurrentUser, Public, Roles } from "../auth/helpers/auth.decorators.js";
import type { UserWithRole } from "../auth/helpers/utils.js";
import { ApiAuthResponses } from "../shared/openapi/auth-responses.decorator.js";
import { ApiErrorDto } from "../shared/openapi/api-error.dto.js";
import {
  PublicResumeDto,
  PublicResumeIdParamDto,
  PublicResumeListItemDto,
  PublicResumeListQueryDto,
  PublicResumeListResponseDto,
  PublicResumeMutationResponseDto,
  PublicResumeSourceQueryDto,
  PublishPublicResumeDto,
  RenamePublicResumeDto,
  UnpublishPublicResumeDto,
} from "./public-resume.dto.js";
import { PublicResumeService } from "./public-resume.service.js";

@ApiTags("public-resumes")
@Controller("public-resumes")
export class PublicResumeController {
  constructor(private readonly publicResumes: PublicResumeService) {}

  @Get()
  @Roles({ roles: ["admin"] })
  @ApiBearerAuth()
  @ApiAuthResponses()
  @ApiOkResponse({ type: PublicResumeListResponseDto })
  list(@Query() query: PublicResumeListQueryDto) {
    return this.publicResumes.list({ query });
  }

  @Get("mine")
  @ApiBearerAuth()
  @ApiAuthResponses()
  @ApiOkResponse({ type: PublicResumeDto })
  @ApiNotFoundResponse({ type: ApiErrorDto })
  getMine(@CurrentUser() current: UserWithRole, @Query() query: PublicResumeSourceQueryDto) {
    return this.publicResumes.getMine({
      userId: current.id,
      sourceResumeId: query.sourceResumeId,
    });
  }

  @Post()
  @HttpCode(201)
  @ApiBearerAuth()
  @ApiAuthResponses()
  @ApiOkResponse({ type: PublicResumeDto })
  publish(@CurrentUser() current: UserWithRole, @Body() body: PublishPublicResumeDto) {
    return this.publicResumes.publish({ userId: current.id, body });
  }

  @Post("unpublish")
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiAuthResponses()
  @ApiOkResponse({ type: PublicResumeMutationResponseDto })
  unpublishBySource(@CurrentUser() current: UserWithRole, @Body() body: UnpublishPublicResumeDto) {
    return this.publicResumes.unpublishBySource({
      userId: current.id,
      sourceResumeId: body.sourceResumeId,
    });
  }

  @Patch(":id")
  @Roles({ roles: ["admin"] })
  @ApiBearerAuth()
  @ApiAuthResponses()
  @ApiNotFoundResponse({ type: ApiErrorDto })
  @ApiOkResponse({ type: PublicResumeListItemDto })
  rename(@Param() params: PublicResumeIdParamDto, @Body() body: RenamePublicResumeDto) {
    return this.publicResumes.rename({
      id: params.id,
      title: body.title,
    });
  }

  @Post(":id/unpublish")
  @Roles({ roles: ["admin"] })
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiAuthResponses()
  @ApiOkResponse({ type: PublicResumeMutationResponseDto })
  unpublishById(@Param() params: PublicResumeIdParamDto) {
    return this.publicResumes.unpublishById({ id: params.id });
  }

  @Public()
  @Get(":id")
  @ApiOkResponse({ type: PublicResumeDto })
  @ApiNotFoundResponse({ type: ApiErrorDto })
  getById(@Param() params: PublicResumeIdParamDto) {
    return this.publicResumes.getById({ id: params.id });
  }
}
