DEFAULT_TEAM = "Developers"
DEFAULT_ROLE = "Developer"


def normalize_role_label(role):
    value = (role or "").strip()
    if not value:
        return value
    normalized = value.lower()
    if normalized in {"security", "system"}:
        return "Security"
    if normalized == "spectator":
        return "Spectator"
    if normalized == "super admin":
        return "Super Admin"
    if normalized == "manager":
        return "Manager"
    if normalized == "qa":
        return "QA"
    if normalized == "developer":
        return "Developer"
    if normalized == "associate":
        return "Associate"
    return value


def merge_team_roles(role=None, team=None, team_roles=None):
    merged = {}

    if isinstance(team_roles, dict):
        for raw_team, raw_role in team_roles.items():
            team_name = str(raw_team or "").strip()
            role_name = normalize_role_label(raw_role)
            if team_name and role_name:
                merged[team_name] = role_name

    team_name = str(team or "").strip() or DEFAULT_TEAM
    role_name = normalize_role_label(role or DEFAULT_ROLE) or DEFAULT_ROLE
    if team_name and role_name:
        merged[team_name] = role_name

    return merged or {DEFAULT_TEAM: DEFAULT_ROLE}


def profile_team_roles(profile):
    if not profile:
        return {DEFAULT_TEAM: DEFAULT_ROLE}
    return merge_team_roles(
        role=getattr(profile, "role", DEFAULT_ROLE),
        team=getattr(profile, "team", DEFAULT_TEAM),
        team_roles=getattr(profile, "team_roles", None),
    )


def is_profile_super_admin(profile):
    legacy_role = normalize_role_label(getattr(profile, "role", ""))
    if legacy_role == "Super Admin":
        return True
    return any(role == "Super Admin" for role in profile_team_roles(profile).values())


def profile_primary_team(profile):
    roles = profile_team_roles(profile)
    current_team = str(getattr(profile, "team", "") or "").strip()
    if current_team and current_team in roles:
        return current_team
    return next(iter(roles.keys()), DEFAULT_TEAM)


def role_for_profile(profile, team=None):
    if not profile:
        return DEFAULT_ROLE
    if is_profile_super_admin(profile):
        return "Super Admin"

    roles = profile_team_roles(profile)
    requested_team = str(team or "").strip()
    if requested_team and requested_team in roles:
        return roles[requested_team]

    primary_team = profile_primary_team(profile)
    if primary_team in roles:
        return roles[primary_team]

    return next(iter(roles.values()), DEFAULT_ROLE)


def normalized_role_for_profile(profile, team=None):
    return (role_for_profile(profile, team) or "").strip().lower()


def user_team_roles(user):
    return profile_team_roles(getattr(user, "profile", None))


def user_teams(user):
    return list(user_team_roles(user).keys()) or [DEFAULT_TEAM]


def role_for_user(user, team=None):
    return role_for_profile(getattr(user, "profile", None), team)


def normalized_role_for_user(user, team=None):
    return (role_for_user(user, team) or "").strip().lower()


def is_user_super_admin(user):
    return is_profile_super_admin(getattr(user, "profile", None))


def primary_user_team(user):
    return profile_primary_team(getattr(user, "profile", None))


def user_has_team(user, team):
    team_name = str(team or "").strip()
    if not team_name:
        return False
    return is_user_super_admin(user) or team_name in user_team_roles(user)


def requested_team(request, fallback=None):
    user = getattr(request, "user", None)
    profile = getattr(user, "profile", None)
    selected = (
        getattr(request, "headers", {}).get("X-Selected-Team")
        or getattr(request, "query_params", {}).get("team")
        or getattr(request, "data", {}).get("team")
        or fallback
    )
    selected = str(selected or "").strip()

    if is_profile_super_admin(profile):
        return selected or profile_primary_team(profile)

    roles = profile_team_roles(profile)
    if selected and selected in roles:
        return selected

    primary_team = profile_primary_team(profile)
    if primary_team in roles:
        return primary_team

    return next(iter(roles.keys()), DEFAULT_TEAM)
