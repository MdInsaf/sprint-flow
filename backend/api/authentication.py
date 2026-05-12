from rest_framework.authentication import TokenAuthentication


class TokenMemberAuthentication(TokenAuthentication):
    """
    Use DRF token authentication to bind requests to Django auth users.
    Clients send: Authorization: Token <key>
    """

    def authenticate(self, request):
        return super().authenticate(request)
